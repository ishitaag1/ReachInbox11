import { existsSync } from 'node:fs';
import path from 'node:path';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { requireAuthPage } from './middleware/auth.js';
import { errorHandler } from './middleware/error.js';
import { emailQueue } from './queue/emailQueue.js';
import { authRouter } from './routes/auth.js';
import { emailsRouter } from './routes/emails.js';
import { sendersRouter } from './routes/senders.js';
import { slackApiRouter, slackAuthRouter } from './routes/slack.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  app.get('/health', (_req, res) => res.json({ ok: true }));

  app.use('/auth', authRouter);
  app.use('/auth/slack', slackAuthRouter);
  app.use('/api/emails', emailsRouter);
  app.use('/api/senders', sendersRouter);
  app.use('/api/slack', slackApiRouter);

  // Live BullMQ dashboard (waiting / delayed / active / completed / failed jobs).
  const board = new ExpressAdapter();
  board.setBasePath('/admin/queues');
  createBullBoard({ queues: [new BullMQAdapter(emailQueue)], serverAdapter: board });
  app.use('/admin/queues', requireAuthPage, board.getRouter());

  // In production, serve the built React app from the same origin.
  const web = path.resolve(process.cwd(), '../frontend/dist');
  if (existsSync(web)) {
    app.use(express.static(web));
    app.get(/^\/(?!api|auth|admin).*/, (_req, res) => res.sendFile(path.join(web, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
