import { Server, Socket } from 'socket.io';
import { PrismaClient } from '@prisma/client';
import { roomManager, PriorityState } from './roomManager';
import { getSessionByPin, getLeaderboard, getFullLeaderboard } from '../services/sessionService';
import { calculateScore, isAnswerCorrect } from '../services/scoringService';
import { clusterEntries, sanitizeEntries, sanitizeEditedClusters, tally } from '../services/priorityService';

const prisma = new PrismaClient();
const queues = new Map<string, Promise<void>>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function enqueue(pin: string, task: () => Promise<void>): Promise<void> {
  const next = (queues.get(pin) ?? Promise.resolve()).then(task);
  const settled = next.catch(() => {});
  queues.set(pin, settled);
  void settled.then(() => { if (queues.get(pin) === settled) queues.delete(pin); });
  return next;
}

function clearTimer(pin: string) {
  const timer = timers.get(pin);
  if (timer) clearTimeout(timer);
  timers.delete(pin);
}

function isPoll(question: any): boolean {
  return question.type === 'OPEN_TEXT' || question.type === 'SLIDER' || question.type === 'PRIORITY' ||
    (question.type === 'MULTIPLE_CHOICE' && !(question.options as any[]).some(o => o.isCorrect));
}

async function closeQuestion(io: Server, pin: string) {
  const room = roomManager.get(pin);
  if (!room || room.status !== 'active') return;
  clearTimer(pin);
  const session = await getSessionByPin(pin);
  const question = session?.quiz.questions[room.currentQ];
  if (!question) return;
  if (!isPoll(question)) {
    await prisma.participant.updateMany({
      where: { sessionId: room.sessionId, answers: { none: { questionId: question.id } } },
      data: { streak: 0 },
    });
  }
  roomManager.update(pin, { status: 'between' });
  io.to(pin).emit('game:question_closed', { index: room.currentQ, questionId: question.id });
  if (question.type === 'PRIORITY') startPriority(io, pin, question);
}

// ── PRIORITY: nuvem -> agrupamento -> votação -> ranking ────────────────────

const REVIEW_MS = Number(process.env.PRIORITY_REVIEW_SECONDS || 15) * 1000;
const VOTE_MS = Number(process.env.PRIORITY_VOTE_SECONDS || 60) * 1000;
const MAX_VOTES = 3;
const priorityTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clearPriorityTimer(pin: string) {
  const t = priorityTimers.get(pin);
  if (t) clearTimeout(t);
  priorityTimers.delete(pin);
}

function stopPriority(pin: string) {
  clearPriorityTimer(pin);
  roomManager.update(pin, { priority: undefined });
}

function ranking(p: PriorityState) {
  const counts: Record<string, number> = {};
  for (const ids of Object.values(p.votes)) for (const id of ids) counts[id] = (counts[id] || 0) + 1;
  return p.clusters
    .map(c => ({ ...c, votes: counts[c.id] || 0 }))
    .sort((a, b) => b.votes - a.votes || b.count - a.count);
}

/** O que todos podem ver: nunca inclui quem enviou ou quem votou em quê. */
function publicPriority(pin: string) {
  const room = roomManager.get(pin);
  const p = room?.priority;
  if (!room || !p) return null;
  const now = Date.now();
  return {
    questionId: p.questionId,
    stage: p.stage,
    method: p.method,
    note: p.note ?? null,
    maxVotes: MAX_VOTES,
    clusters: p.stage === 'result' ? ranking(p) : p.clusters,
    reviewMs: p.stage === 'review' && p.reviewEndsAt ? Math.max(0, p.reviewEndsAt - now) : null,
    voteMs: p.stage === 'voting' && p.voteEndsAt ? Math.max(0, p.voteEndsAt - now) : null,
    voters: Object.keys(p.votes).length,
    total: room.totalParticipants,
  };
}

function emitPriority(io: Server, pin: string) {
  const state = publicPriority(pin);
  if (state) io.to(pin).emit('priority:state', state);
}

function startPriority(io: Server, pin: string, question: any) {
  const room = roomManager.get(pin);
  if (!room) return;
  clearPriorityTimer(pin);
  const token = Date.now() + Math.random();
  const sessionId = room.sessionId;
  roomManager.update(pin, {
    priority: { questionId: question.id, stage: 'clustering', clusters: [], method: 'simples', votes: {}, token },
  });
  emitPriority(io, pin);

  void (async () => {
    const answers = await prisma.answer.findMany({
      where: { questionId: question.id, participant: { sessionId } },
      select: { value: true }, // só o texto: nome e apelido nunca saem daqui
    });
    const entries = answers.flatMap(a => sanitizeEntries(a.value));
    const result = entries.length
      ? await clusterEntries(entries, question.text)
      : { clusters: [], method: 'simples' as const, note: 'vazio' };
    await enqueue(pin, async () => {
      const current = roomManager.get(pin);
      if (!current?.priority || current.priority.token !== token || current.priority.stage !== 'clustering') return;
      const p = current.priority;
      p.clusters = result.clusters;
      p.method = result.method;
      p.note = result.note;
      if (p.clusters.length < 2) {
        // nada para votar: mostra direto o que veio
        p.stage = 'result';
        await savePriority(pin);
      } else {
        p.stage = 'review';
        p.reviewEndsAt = Date.now() + REVIEW_MS;
        priorityTimers.set(pin, setTimeout(() => {
          void enqueue(pin, () => openVote(io, pin, token)).catch(e => console.error('[priority] auto open failed', e));
        }, REVIEW_MS));
      }
      emitPriority(io, pin);
    });
  })().catch(error => {
    console.error('[priority] clustering failed', error);
  });
}

async function openVote(io: Server, pin: string, token: number, edited?: unknown) {
  const room = roomManager.get(pin);
  const p = room?.priority;
  if (!p || p.token !== token || p.stage !== 'review') return;
  if (edited !== undefined) {
    const clusters = sanitizeEditedClusters(edited);
    if (clusters) p.clusters = clusters;
  }
  clearPriorityTimer(pin);
  p.stage = 'voting';
  p.reviewEndsAt = undefined;
  p.voteEndsAt = Date.now() + VOTE_MS;
  priorityTimers.set(pin, setTimeout(() => {
    void enqueue(pin, () => closeVote(io, pin, token)).catch(e => console.error('[priority] auto close failed', e));
  }, VOTE_MS));
  emitPriority(io, pin);
}

async function closeVote(io: Server, pin: string, token: number) {
  const room = roomManager.get(pin);
  const p = room?.priority;
  if (!p || p.token !== token || p.stage !== 'voting') return;
  clearPriorityTimer(pin);
  p.stage = 'result';
  p.voteEndsAt = undefined;
  await savePriority(pin);
  emitPriority(io, pin);
}

async function savePriority(pin: string) {
  const room = roomManager.get(pin);
  const p = room?.priority;
  if (!room || !p) return;
  const clusters = ranking(p);
  const data = { method: p.method, clusters: clusters as any, totalVoters: Object.keys(p.votes).length };
  try {
    await prisma.priorityRound.upsert({
      where: { sessionId_questionId: { sessionId: room.sessionId, questionId: p.questionId } },
      create: { sessionId: room.sessionId, questionId: p.questionId, ...data },
      update: data,
    });
  } catch (error) {
    // salvar o histórico não pode travar a aula
    console.error('[priority] could not save round', error);
  }
}

function armTimer(io: Server, pin: string, timeLimit: number) {
  clearTimer(pin);
  const room = roomManager.get(pin);
  if (!room) return;
  const startedAt = room.questionStartedAt;
  const index = room.currentQ;
  const sessionId = room.sessionId;
  const expire = () => enqueue(pin, async () => {
    const current = roomManager.get(pin);
    if (!current || current.sessionId !== sessionId || current.currentQ !== index ||
        current.questionStartedAt !== startedAt || current.status !== 'active') return;
    await closeQuestion(io, pin);
  }).catch(error => {
    console.error('[ws] question timeout failed', error);
    const current = roomManager.get(pin);
    if (current?.sessionId === sessionId && current.currentQ === index &&
        current.questionStartedAt === startedAt && current.status === 'active') {
      timers.set(pin, setTimeout(expire, 1000));
    }
  });
  timers.set(pin, setTimeout(expire, Math.max(0, startedAt + timeLimit * 1000 - Date.now())));
}

// A player who arrives (or comes back) mid-game sees what everyone sees now: the open question with
// the time that is left, or the Prioridades stage. Points use the same clock as everyone else
// (time since the question opened), so arriving late neither helps nor hurts beyond the time lost.
const MIN_LATE_SECONDS = 3;
async function sendCurrentState(socket: Socket, pin: string, participantId: string) {
  const room = roomManager.get(pin);
  if (!room) return;
  if (room.status === 'active') {
    const session = await getSessionByPin(pin);
    const question = session?.quiz.questions[room.currentQ];
    if (!session || !question) return;
    const left = Math.floor((question.timeLimit * 1000 - (Date.now() - room.questionStartedAt)) / 1000);
    const answered = await prisma.answer.findUnique({ where: { participantId_questionId: { participantId, questionId: question.id } } });
    if (left >= MIN_LATE_SECONDS && !answered) {
      socket.emit('game:question', { index: room.currentQ, total: session.quiz.questions.length, question: stripCorrectAnswers(question), timeLimit: left });
    }
    return;
  }
  const state = publicPriority(pin);
  if (state) socket.emit('priority:state', state);
}

export function registerEvents(io: Server, socket: Socket) {
  function onRoom(event: string, handler: (data: any, receivedAt: number) => Promise<void>, player = false) {
    socket.on(event, (data: any = {}) => {
      const receivedAt = Date.now();
      const pin = player ? socket.data.pin : data?.pin;
      if (typeof pin !== 'string') return;
      void enqueue(pin, () => handler(data, receivedAt)).catch(error => {
        console.error(`[ws] ${event} failed`, error);
        socket.emit('error', { msg: 'Unable to process request. Please try again.' });
      });
    });
  }

  socket.on('spectator:join', ({ pin }: { pin: string }) => {
    const room = roomManager.get(pin);
    if (!room) return socket.emit('error', { msg: 'Room not found' });
    socket.join(pin);
    socket.emit('spectator:joined', { status: room.status, currentQ: room.currentQ, totalParticipants: room.totalParticipants });
  });

  onRoom('host:join', async ({ pin, maxParticipants }) => {
    const session = await getSessionByPin(pin);
    if (!session) { socket.emit('error', { msg: 'Session not found' }); return; }
    socket.join(pin);
    const existing = roomManager.get(pin);
    if (existing && existing.sessionId === session.id) {
      roomManager.update(pin, { hostSocketId: socket.id });
    } else {
      clearTimer(pin);
      roomManager.create(pin, session.id, socket.id, maxParticipants ?? 0);
      // Same quiz opened again (second tab, reloaded slide button): players waiting in an older,
      // not yet started room of this host move to the new one instead of being stranded there.
      const older = await prisma.quizSession.findMany({
        where: { quizId: session.quizId, hostId: session.hostId, status: 'WAITING', NOT: { id: session.id } },
        select: { pin: true },
      });
      for (const o of older) {
        if (roomManager.get(o.pin)?.status === 'waiting') io.to(o.pin).emit('game:replay', { pin });
      }
    }
    socket.emit('host:joined', { session });
    const state = publicPriority(pin);
    if (state) socket.emit('priority:state', state);
  });

  onRoom('player:join', async ({ pin, nickname, avatar, participantId }) => {
    const room = roomManager.get(pin);
    if (!room) { socket.emit('error', { msg: 'Room not found' }); return; }
    // Reconnection (Wi-Fi blip, phone screen locked): reattach the same participant, even mid-game
    if (typeof participantId === 'string' && participantId) {
      const existing = await prisma.participant.findFirst({ where: { id: participantId, sessionId: room.sessionId } });
      if (existing) {
        socket.join(pin);
        socket.data.participantId = existing.id;
        socket.data.pin = pin;
        socket.emit('player:joined', { participant: existing, late: room.status !== 'waiting' });
        await sendCurrentState(socket, pin, existing.id);
        return;
      }
    }
    // Latecomers (online class: someone always arrives late or drops) join mid-game and answer
    // right away: the open question if enough time is left, else the next one. Only a finished game
    // refuses new players.
    if (room.status === 'finished') { socket.emit('error', { msg: 'Game already ended' }); return; }
    if (room.maxParticipants > 0 && room.totalParticipants >= room.maxParticipants) {
      socket.emit('error', { msg: 'Room is full' }); return;
    }
    const sessionExists = await prisma.quizSession.findUnique({ where: { id: room.sessionId }, select: { id: true } });
    if (!sessionExists) {
      clearTimer(pin);
      roomManager.delete(pin);
      socket.emit('error', { msg: 'Room not found' }); return;
    }
    const participant = await prisma.participant.create({ data: { sessionId: room.sessionId, nickname, avatar } });
    socket.join(pin);
    socket.data.participantId = participant.id;
    socket.data.pin = pin;
    roomManager.update(pin, { totalParticipants: room.totalParticipants + 1 });
    socket.emit('player:joined', { participant, late: room.status !== 'waiting' });
    await sendCurrentState(socket, pin, participant.id);
    io.to(pin).emit('room:player_joined', { participant: { id: participant.id, nickname, avatar }, total: room.totalParticipants });
  });

  onRoom('host:start', async ({ pin }) => {
    const room = roomManager.get(pin);
    if (!room || room.hostSocketId !== socket.id || room.status !== 'waiting') return;
    const session = await getSessionByPin(pin);
    const question = session?.quiz.questions[0];
    if (!session || !question) return;
    await prisma.quizSession.update({ where: { id: room.sessionId }, data: { status: 'ACTIVE', startedAt: new Date() } });
    roomManager.update(pin, { status: 'active', currentQ: 0, questionStartedAt: Date.now(), answerCount: 0 });
    armTimer(io, pin, question.timeLimit);
    io.to(pin).emit('game:start');
    io.to(pin).emit('game:question', { index: 0, total: session.quiz.questions.length, question: stripCorrectAnswers(question), timeLimit: question.timeLimit });
  });

  onRoom('player:answer', async (data, receivedAt) => {
    let value = data?.value;
    const { participantId, pin } = socket.data;
    if (!participantId || !pin) return;
    const room = roomManager.get(pin);
    if (!room || room.status !== 'active') { socket.emit('error', { msg: 'Question is closed' }); return; }
    const session = await getSessionByPin(pin);
    const question = session?.quiz.questions[room.currentQ];
    if (!question) return;
    const responseTimeMs = receivedAt - room.questionStartedAt;
    if (responseTimeMs < 0 || responseTimeMs >= question.timeLimit * 1000) {
      await closeQuestion(io, pin);
      socket.emit('error', { msg: 'Time is up. Answer not accepted.' });
      return;
    }
    const participant = await prisma.participant.findUnique({ where: { id: participantId } });
    if (!participant || participant.sessionId !== room.sessionId) return;
    const previous = await prisma.answer.findUnique({ where: { participantId_questionId: { participantId, questionId: question.id } } });
    if (previous) { socket.emit('error', { msg: 'Answer already submitted' }); return; }
    if (question.type === 'PRIORITY') {
      value = sanitizeEntries(value);
      if ((value as string[]).length === 0) { socket.emit('error', { msg: 'Empty answer' }); return; }
    }
    const correctResult = isAnswerCorrect(question.type, value, question.options as any);
    const poll = correctResult === null;
    const correct = correctResult === true;
    const { pointsEarned, newStreak, comboBonus, timeBonus } = poll
      ? { pointsEarned: 0, newStreak: participant.streak, comboBonus: 0, timeBonus: 0 }
      : calculateScore(correct, responseTimeMs, question.timeLimit * 1000, participant.streak, question.pointsBase);
    await prisma.$transaction([
      prisma.answer.create({ data: { participantId, questionId: question.id, value: value as any, isCorrect: correct, pointsEarned, responseTimeMs } }),
      prisma.participant.update({ where: { id: participantId }, data: { score: { increment: pointsEarned }, streak: newStreak } }),
    ]);
    roomManager.update(pin, { answerCount: room.answerCount + 1 });
    socket.emit('player:answer_result', { correct: poll ? null : correct, pointsEarned, comboBonus, timeBonus, newStreak });
    io.to(pin).emit('room:answer_count', { count: room.answerCount, total: room.totalParticipants });
    io.to(room.hostSocketId).emit('host:answer_count', { count: room.answerCount, total: room.totalParticipants });
    if (poll || question.type === 'TRUE_FALSE' || question.type === 'PUZZLE') {
      const answers = await prisma.answer.findMany({ where: { questionId: question.id, participant: { sessionId: room.sessionId } }, select: { value: true, isCorrect: true } });
      const base = { type: question.type, totalAnswers: answers.length };
      if (question.type === 'MULTIPLE_CHOICE' || question.type === 'TRUE_FALSE') {
        const counts: Record<string, number> = {};
        for (const a of answers) {
          const ids = Array.isArray(a.value) ? a.value as string[] : [String(a.value)];
          for (const id of ids) counts[id] = (counts[id] || 0) + 1;
        }
        io.to(pin).emit('room:vote_update', { ...base, distribution: (question.options as any[]).map(o => ({ id: o.id, text: o.text, count: counts[o.id] || 0 })) });
      } else if (question.type === 'OPEN_TEXT') {
        const freq: Record<string, number> = {};
        for (const a of answers) { const word = String(a.value ?? '').toLowerCase().trim(); if (word) freq[word] = (freq[word] || 0) + 1; }
        io.to(pin).emit('room:vote_update', { ...base, wordFrequency: freq });
      } else if (question.type === 'PRIORITY') {
        const freq: Record<string, number> = {};
        for (const it of tally(answers.flatMap(a => sanitizeEntries(a.value)))) freq[it.text.toLowerCase()] = it.count;
        io.to(pin).emit('room:vote_update', { ...base, wordFrequency: freq });
      } else if (question.type === 'SLIDER') {
        const vals = answers.map(a => Number(a.value)).filter(v => !isNaN(v));
        io.to(pin).emit('room:vote_update', { ...base, totalAnswers: vals.length, avg: vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : 0, min: vals.length ? Math.min(...vals) : 0, max: vals.length ? Math.max(...vals) : 0 });
      } else if (question.type === 'PUZZLE') {
        const correctCount = answers.filter(a => a.isCorrect).length;
        io.to(pin).emit('room:vote_update', { ...base, correctCount, incorrectCount: answers.length - correctCount });
      }
    }
  }, true);

  onRoom('host:next', async ({ pin }) => {
    const room = roomManager.get(pin);
    if (!room || room.hostSocketId !== socket.id || (room.status !== 'active' && room.status !== 'between')) return;
    const session = await getSessionByPin(pin);
    if (!session) return;
    if (room.status === 'active' && session.quiz.questions[room.currentQ]?.type === 'PRIORITY') {
      await closeQuestion(io, pin); // fecha a nuvem e começa o agrupamento; não avança ainda
      return;
    }
    stopPriority(pin);
    await closeQuestion(io, pin);
    io.to(pin).emit('game:leaderboard', { leaderboard: await getLeaderboard(room.sessionId) });
    const nextIndex = room.currentQ + 1;
    if (nextIndex >= session.quiz.questions.length) {
      await prisma.quizSession.update({ where: { id: room.sessionId }, data: { status: 'FINISHED', endedAt: new Date() } });
      clearTimer(pin);
      roomManager.update(pin, { status: 'finished' });
      io.to(pin).emit('game:end', { leaderboard: await getFullLeaderboard(room.sessionId) });
      return;
    }
    const question = session.quiz.questions[nextIndex];
    await prisma.quizSession.update({ where: { id: room.sessionId }, data: { currentQ: nextIndex, status: 'ACTIVE' } });
    roomManager.update(pin, { currentQ: nextIndex, questionStartedAt: Date.now(), answerCount: 0, status: 'active' });
    armTimer(io, pin, question.timeLimit);
    io.to(pin).emit('game:question', { index: nextIndex, total: session.quiz.questions.length, question: stripCorrectAnswers(question), timeLimit: question.timeLimit });
  });

  // ── PRIORITY: controles do apresentador e voto dos participantes ──
  onRoom('host:priority_hold', async ({ pin }) => {
    const room = roomManager.get(pin);
    const p = room?.priority;
    if (!room || room.hostSocketId !== socket.id || !p || p.stage !== 'review') return;
    clearPriorityTimer(pin);
    p.reviewEndsAt = undefined; // pausa a abertura automática enquanto ele ajusta
    emitPriority(io, pin);
  });

  onRoom('host:priority_open', async ({ pin, clusters }) => {
    const room = roomManager.get(pin);
    const p = room?.priority;
    if (!room || room.hostSocketId !== socket.id || !p) return;
    await openVote(io, pin, p.token, clusters);
  });

  onRoom('host:priority_close', async ({ pin }) => {
    const room = roomManager.get(pin);
    const p = room?.priority;
    if (!room || room.hostSocketId !== socket.id || !p) return;
    await closeVote(io, pin, p.token);
  });

  onRoom('player:priority_vote', async ({ ids }) => {
    const { participantId, pin } = socket.data;
    if (!participantId || !pin) return;
    const room = roomManager.get(pin);
    const p = room?.priority;
    if (!room || !p || p.stage !== 'voting') { socket.emit('error', { msg: 'Voting is closed' }); return; }
    if (p.votes[participantId]) { socket.emit('error', { msg: 'Vote already submitted' }); return; }
    const valid = new Set(p.clusters.map(c => c.id));
    const chosen = [...new Set(Array.isArray(ids) ? ids.filter((id: unknown) => typeof id === 'string' && valid.has(id)) : [])].slice(0, MAX_VOTES) as string[];
    if (chosen.length === 0) { socket.emit('error', { msg: 'Choose at least one option' }); return; }
    p.votes[participantId] = chosen;
    socket.emit('priority:voted', { ids: chosen });
    const voters = Object.keys(p.votes).length;
    io.to(pin).emit('priority:voters', { voters, total: room.totalParticipants });
    if (voters >= room.totalParticipants) await closeVote(io, pin, p.token); // todos votaram
  }, true);

  onRoom('host:end', async ({ pin }) => {
    const room = roomManager.get(pin);
    if (!room || room.hostSocketId !== socket.id || room.status === 'finished') return;
    stopPriority(pin);
    await closeQuestion(io, pin);
    stopPriority(pin);
    await prisma.quizSession.update({ where: { id: room.sessionId }, data: { status: 'FINISHED', endedAt: new Date() } });
    clearTimer(pin);
    roomManager.update(pin, { status: 'finished' });
    io.to(pin).emit('game:end', { leaderboard: await getFullLeaderboard(room.sessionId) });
  });

  // ── HOST: starts a new game of the same quiz and takes players along ──
  onRoom('host:replay', async ({ pin, newPin }) => {
    const room = roomManager.get(pin);
    if (!room || room.hostSocketId !== socket.id) return;
    const next = await getSessionByPin(newPin);
    const current = await prisma.quizSession.findUnique({ where: { id: room.sessionId }, select: { hostId: true } });
    if (!next || !current || next.hostId !== current.hostId) return;
    socket.to(pin).emit('game:replay', { pin: newPin });
  });

  socket.on('disconnect', () => {
    const room = roomManager.findBySocketId(socket.id);
    if (room) io.to(room.pin).emit('host:disconnected');
  });
}

function stripCorrectAnswers(question: any) {
  const { options, ...rest } = question;
  return { ...rest, options: (options as any[]).map(({ id, text }: any) => ({ id, text })) };
}
