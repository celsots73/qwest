import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import { setupSocket } from './socket';
import authRouter from './routes/auth';
import quizzesRouter from './routes/quizzes';
import sessionsRouter from './routes/sessions';
import reportsRouter from './routes/reports';
import importRouter from './routes/import';
import selfpacedRouter from './routes/selfpaced';
import adminRouter from './routes/admin';
import { PrismaClient } from '@prisma/client';

const app = express();
const server = http.createServer(app);

app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL || '*', credentials: true }));
app.use(express.json({ limit: '10mb' }));

app.use('/api/auth', authRouter);
app.use('/api/quizzes', quizzesRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/import', importRouter);
app.use('/api/selfpaced', selfpacedRouter);

app.use('/api/admin', adminRouter);
app.get('/health', (_req, res) => res.json({ ok: true, app: 'Qwest' }));

const io = setupSocket(server);
app.set('io', io);

// Last line of defense: log instead of crashing every live game.
process.on('unhandledRejection', err => console.error('[unhandledRejection]', err));

const PORT = process.env.PORT || 4000;
// Databases created before roles existed have no ADMIN: promote the oldest user so nobody is locked out.
async function ensureAdmin() {
  const prisma = new PrismaClient();
  try {
    if (await prisma.user.count({ where: { role: 'ADMIN' } })) return;
    const first = await prisma.user.findFirst({ orderBy: { createdAt: 'asc' } });
    if (!first) return;
    await prisma.user.update({ where: { id: first.id }, data: { role: 'ADMIN', isActive: true } });
    console.log(`[bootstrap] ${first.email} promoted to ADMIN`);
  } catch (err) {
    console.error('[bootstrap] ensureAdmin failed', err);
  } finally {
    await prisma.$disconnect();
  }
}

void ensureAdmin();
server.listen(PORT, () => console.log(`Qwest backend running on :${PORT}`));

export { app, server };
