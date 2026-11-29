import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../middleware/error.js';
import { requireAuth } from '../middleware/auth.js';
import { addSender, createEtherealSender, listSenders, toPublicSender } from '../services/senderService.js';

export const sendersRouter = Router();
sendersRouter.use(requireAuth);

sendersRouter.get('/', async (req, res) => {
  res.json({ senders: (await listSenders(req.user!.id)).map(toPublicSender) });
});

const createSchema = z.union([
  // { mode: "ethereal" } → auto-provision a brand-new Ethereal inbox
  z.object({ mode: z.literal('ethereal'), name: z.string().trim().min(1).max(100).optional() }),
  // { mode: "manual", ... } → bring an existing Ethereal (or any SMTP) account
  z.object({
    mode: z.literal('manual'),
    name: z.string().trim().min(1).max(100),
    email: z.string().email(),
    smtpUser: z.string().min(1),
    smtpPass: z.string().min(1),
    smtpHost: z.string().default('smtp.ethereal.email'),
    smtpPort: z.coerce.number().int().default(587),
  }),
]);

sendersRouter.post('/', async (req, res) => {
  const input = createSchema.parse(req.body);
  if (input.mode === 'ethereal') {
    try {
      const s = await createEtherealSender(req.user!.id, input.name ?? req.user!.name);
      res.status(201).json({ sender: toPublicSender(s) });
    } catch (err) {
      throw new HttpError(502, `Could not create an Ethereal account: ${(err as Error).message}`);
    }
    return;
  }
  const s = await addSender(req.user!.id, input.name, {
    email: input.email,
    smtp_user: input.smtpUser,
    smtp_pass: input.smtpPass,
    smtp_host: input.smtpHost,
    smtp_port: input.smtpPort,
    smtp_secure: input.smtpPort === 465,
  });
  res.status(201).json({ sender: toPublicSender(s) });
});
