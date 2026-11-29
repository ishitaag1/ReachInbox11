import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { HttpError } from '../middleware/error.js';
import { requireAuth } from '../middleware/auth.js';
import { emailStats, getEmail, listEmails, scheduleBatch, search, type EmailTab } from '../services/emailService.js';
import { getUserSender } from '../services/senderService.js';

export const emailsRouter = Router();
emailsRouter.use(requireAuth);

const MAX_RECIPIENTS = 10_000;

const scheduleSchema = z.object({
  senderId: z.string().uuid(),
  subject: z.string().trim().min(1, 'Subject is required').max(500),
  body: z.string().min(1, 'Body is required').max(200_000),
  recipients: z.array(z.string().trim().email('Invalid email address')).min(1, 'Add at least one recipient').max(MAX_RECIPIENTS),
  /** ISO timestamp; omitted / past = start now. */
  startAt: z.string().datetime({ offset: true }).optional(),
  /** Seconds between two consecutive emails of this batch. */
  delaySeconds: z.coerce.number().int().min(0).max(86_400).default(Math.ceil(env.MIN_DELAY_BETWEEN_EMAILS_MS / 1000)),
  /** Max emails per hour for this batch (capped by MAX_EMAILS_PER_HOUR_PER_SENDER). */
  hourlyLimit: z.coerce.number().int().min(1).default(env.MAX_EMAILS_PER_HOUR_PER_SENDER),
});

/**
 * POST /api/emails/schedule
 * Optional `Idempotency-Key` header: re-sending the same request returns the
 * original batch instead of scheduling the emails a second time.
 */
emailsRouter.post('/schedule', async (req, res) => {
  const input = scheduleSchema.parse(req.body);
  const sender = await getUserSender(req.user!.id, input.senderId);
  if (!sender) throw new HttpError(404, 'Sender not found');

  const start = input.startAt ? new Date(input.startAt) : new Date();
  const result = await scheduleBatch({
    userId: req.user!.id,
    sender,
    subject: input.subject,
    body: input.body,
    recipients: input.recipients,
    startAt: start.getTime() < Date.now() ? new Date() : start,
    delayMs: input.delaySeconds * 1000,
    hourlyLimit: input.hourlyLimit,
    idempotencyKey: req.header('Idempotency-Key') ?? undefined,
  });
  res.status(result.duplicate ? 200 : 201).json(result);
});

const listSchema = z.object({
  tab: z.enum(['scheduled', 'sent']).default('scheduled'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

emailsRouter.get('/', async (req, res) => {
  const q = listSchema.parse(req.query);
  res.json(await listEmails(req.user!.id, q.tab as EmailTab, q.limit, q.offset));
});

emailsRouter.get('/stats', async (req, res) => {
  res.json(await emailStats(req.user!.id));
});

const searchSchema = z.object({ q: z.string().trim().min(1).max(200), tab: z.enum(['scheduled', 'sent']).optional() });

emailsRouter.get('/search', async (req, res) => {
  const q = searchSchema.parse(req.query);
  res.json(await search(req.user!.id, q.q, q.tab));
});

emailsRouter.get('/:id', async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const email = id.success ? await getEmail(req.user!.id, id.data) : null;
  if (!email) throw new HttpError(404, 'Email not found');
  res.json(email);
});
