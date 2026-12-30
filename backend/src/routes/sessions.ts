import { Router } from 'express';
import { z } from 'zod';
import { PrismaClient, SessionMode } from '@prisma/client';
import { requireAuth, AuthRequest } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { createSession, getSessionByPin, getFullLeaderboard } from '../services/sessionService';
import { roomManager } from '../socket/roomManager';
import type { Server } from 'socket.io';

const router = Router();
const prisma = new PrismaClient();

const createSchema = z.object({
  quizId: z.string(),
  mode: z.nativeEnum(SessionMode).default('COMPETITIVE'),
});

// Create session (returns PIN)
router.post('/', requireAuth, validate(createSchema), async (req: AuthRequest, res) => {
  try {
    // check quiz belongs to user
    const quiz = await prisma.quiz.findFirst({ where: { id: req.body.quizId, authorId: req.userId } });
    if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

    const session = await createSession(req.body.quizId, req.userId!, req.body.mode);
    res.status(201).json(session);
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Failed to create session' });
  }
});

// Get session by PIN (public — participant uses this)
router.get('/pin/:pin', async (req, res) => {
  const session = await getSessionByPin(req.params.pin);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.status === 'FINISHED') return res.status(410).json({ error: 'Session already ended' });
  res.json({ id: session.id, pin: session.pin, status: session.status, quiz: { title: session.quiz.title } });
});

// Find the open room of a quiz (public — fixed link /play?quiz=<id> on the presenter's slide).
// Returns only what a participant needs to join: never questions, answers or owner data.
router.get('/quiz/:quizId/current', async (req, res) => {
  const { quizId } = req.params;
  if (!/^[a-z0-9]{10,40}$/i.test(quizId)) return res.status(404).json({ error: 'Quiz not found' });

  const quiz = await prisma.quiz.findUnique({ where: { id: quizId }, select: { title: true } });
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });

  const sessions = await prisma.quizSession.findMany({
    where: { quizId, status: { not: 'FINISHED' }, mode: { not: 'SELF_PACED' } },
    orderBy: { createdAt: 'desc' },
    select: { pin: true },
    take: 50,
  });

  // A room exists only while the presenter screen is open; DB rows alone may be abandoned sessions.
  // The newest live room wins, started or not: latecomers join mid-game, and an abandoned
  // older room (presenter tab closed) never holds the link once a new one is opened.
  const io = req.app.get('io') as Server | undefined;
  for (const { pin } of sessions) {
    const room = roomManager.get(pin);
    if (!room || room.status === 'finished') continue;
    if (io && !io.sockets.sockets.has(room.hostSocketId)) continue;
    return res.json({ state: 'open', pin, quiz: { title: quiz.title } });
  }
  res.json({ state: 'not_started', quiz: { title: quiz.title } });
});

// Get session results (host only)
router.get('/:id/results', requireAuth, async (req: AuthRequest, res) => {
  const session = await prisma.quizSession.findFirst({
    where: { id: req.params.id, hostId: req.userId },
    include: {
      quiz: { include: { questions: true } },
      participants: {
        include: { answers: true },
        orderBy: { score: 'desc' },
      },
    },
  });
  if (!session) return res.status(404).json({ error: 'Session not found' });
  res.json(session);
});

// Close the live room (if any) so nobody can join or play a deleted session
function closeRooms(req: AuthRequest, pins: string[]) {
  const io = req.app.get('io') as Server | undefined;
  for (const pin of pins) {
    if (!roomManager.get(pin)) continue;
    io?.to(pin).emit('session:deleted');
    roomManager.delete(pin);
  }
}

const bulkDeleteSchema = z.object({ ids: z.array(z.string()).min(1).max(500) });

// Delete several sessions at once (host only; ids of other hosts are ignored)
router.post('/bulk-delete', requireAuth, validate(bulkDeleteSchema), async (req: AuthRequest, res) => {
  try {
    const sessions = await prisma.quizSession.findMany({
      where: { id: { in: req.body.ids }, hostId: req.userId },
      select: { id: true, pin: true },
    });
    if (sessions.length) {
      await prisma.quizSession.deleteMany({ where: { id: { in: sessions.map(s => s.id) } } });
      closeRooms(req, sessions.map(s => s.pin));
    }
    res.json({ deleted: sessions.length });
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Failed to delete sessions' });
  }
});

// Delete session (host only)
router.delete('/:id', requireAuth, async (req: AuthRequest, res) => {
  const session = await prisma.quizSession.findFirst({ where: { id: req.params.id, hostId: req.userId } });
  if (!session) return res.status(404).json({ error: 'Session not found' });
  await prisma.quizSession.delete({ where: { id: req.params.id } });
  closeRooms(req, [session.pin]);
  res.status(204).send();
});

// List host's sessions
router.get('/', requireAuth, async (req: AuthRequest, res) => {
  const sessions = await prisma.quizSession.findMany({
    where: { hostId: req.userId },
    include: {
      quiz: { select: { title: true } },
      _count: { select: { participants: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json(sessions);
});

export default router;
