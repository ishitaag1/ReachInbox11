CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  google_id   TEXT UNIQUE NOT NULL,
  email       TEXT NOT NULL,
  name        TEXT NOT NULL,
  avatar_url  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every user can send from several Ethereal SMTP mailboxes ("senders").
CREATE TABLE IF NOT EXISTS senders (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  smtp_host   TEXT NOT NULL,
  smtp_port   INT  NOT NULL,
  smtp_secure BOOLEAN NOT NULL DEFAULT false,
  smtp_user   TEXT NOT NULL,
  smtp_pass   TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, email)
);

-- One row per "Compose -> Schedule" action.
CREATE TABLE IF NOT EXISTS email_batches (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_id        UUID NOT NULL REFERENCES senders(id) ON DELETE CASCADE,
  subject          TEXT NOT NULL,
  body             TEXT NOT NULL,
  start_at         TIMESTAMPTZ NOT NULL,
  delay_ms         INT NOT NULL,
  hourly_limit     INT NOT NULL,
  total            INT NOT NULL,
  idempotency_key  TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key)
);

DO $$ BEGIN
  CREATE TYPE email_status AS ENUM ('scheduled', 'rate_limited', 'sending', 'sent', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- One row per recipient. This table is the source of truth; BullMQ only holds
-- a pointer (jobId = email id) and the delay.
CREATE TABLE IF NOT EXISTS emails (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id      UUID NOT NULL REFERENCES email_batches(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_id     UUID NOT NULL REFERENCES senders(id) ON DELETE CASCADE,
  to_email      TEXT NOT NULL,
  subject       TEXT NOT NULL,
  body          TEXT NOT NULL,
  scheduled_at  TIMESTAMPTZ NOT NULL,
  status        email_status NOT NULL DEFAULT 'scheduled',
  attempts      INT NOT NULL DEFAULT 0,
  locked_at     TIMESTAMPTZ,
  sent_at       TIMESTAMPTZ,
  failed_at     TIMESTAMPTZ,
  error         TEXT,
  message_id    TEXT,
  preview_url   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (batch_id, to_email)
);

CREATE INDEX IF NOT EXISTS emails_user_status_sched_idx ON emails (user_id, status, scheduled_at);
CREATE INDEX IF NOT EXISTS emails_user_sent_idx ON emails (user_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS emails_pending_idx ON emails (status) WHERE status IN ('scheduled', 'rate_limited', 'sending');

-- Slack connection per user (the "tenant" in this app).
CREATE TABLE IF NOT EXISTS slack_connections (
  user_id       UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  team_id       TEXT,
  team_name     TEXT,
  channel       TEXT,
  webhook_url   TEXT NOT NULL,
  access_token  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
