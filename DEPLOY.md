# Deploying ReachInbox on Render

The whole app (dashboard, API, BullMQ worker, Bull Board, Postgres and Redis) runs on
[Render](https://render.com) from the `render.yaml` Blueprint in this repo.

| What | Render resource | Plan |
| --- | --- | --- |
| React dashboard + API + email worker (one process) | Web service `reachinbox` | Free (Starter recommended, see below) |
| Postgres | `reachinbox-db` | Free |
| Redis (BullMQ queue + rate limiter) | Key Value `reachinbox-redis` | Free |
| Elasticsearch | not deployed | Search falls back to Postgres automatically |

The dashboard is served by the API from the same URL, so there is only **one address** to
remember, and the login cookie works without any CORS setup.

## Before you start: one important limit of the free plan

Render's **free** web services block outgoing SMTP (ports 25, 465 and 587), and Ethereal
uses port 587. On the free plan the site, login, scheduling, Bull Board and Slack all work,
but emails **will not actually be sent** (they end up `failed` after retries). Free services
also go to sleep after 15 minutes without visitors, so a scheduled email only goes out once
someone opens the site again.

Switching just the `reachinbox` web service to the **Starter** instance type ($7/month,
billed per second, so a few days for a demo costs well under a dollar) fixes both. Postgres
and Redis can stay free. You can switch at any time in step 6.

## 1. Merge the deploy pull request

Merge the PR that added `render.yaml` and this file into `main`.

## 2. Create the app on Render

1. Go to <https://dashboard.render.com> and sign up / log in **with GitHub**, using the
   GitHub account that owns the `ReachInbox` repo.
2. Click **New +** (top right) → **Blueprint**.
3. Pick the **ReachInbox** repository. If it is not listed, click **Configure GitHub** and
   give Render access to it.
4. Render reads `render.yaml` and shows the three resources. Give the Blueprint any name
   (e.g. `reachinbox`).
5. Render asks for four values. Copy them from your local `backend/.env` file:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `SLACK_CLIENT_ID`
   - `SLACK_CLIENT_SECRET`

   Everything else (database URL, Redis URL, `JWT_SECRET`, site URL) is filled in
   automatically. Do not paste these values anywhere else.
6. Click **Apply** (or **Deploy Blueprint**). The first build takes about 3 to 5 minutes.

When it is done, open the `reachinbox` service. Its address is shown at the top, something
like `https://reachinbox-abcd.onrender.com`. Below, this is called **YOUR-URL**.
Opening `YOUR-URL/health` should show `{"ok":true}`.

## 3. Tell Google about the new address

1. Go to <https://console.cloud.google.com/apis/credentials> (same project you used locally).
2. Click your **OAuth 2.0 Client ID**.
3. Under **Authorized JavaScript origins**, click **Add URI** and paste `YOUR-URL`.
4. Under **Authorized redirect URIs**, click **Add URI** and paste
   `YOUR-URL/auth/google/callback`.
5. Click **Save**. Google can take a few minutes to apply it.

Keep the existing `http://localhost:...` entries so local development still works.

If your OAuth consent screen is in **Testing** mode, only the Google accounts listed under
**Audience → Test users** (or **OAuth consent screen → Test users**) can log in. Add anyone
who needs to try the app (e.g. the reviewer), or click **Publish app**.

## 4. Tell Slack about the new address

1. Go to <https://api.slack.com/apps> and open your ReachInbox Slack app.
2. Left menu: **OAuth & Permissions** → **Redirect URLs** → **Add New Redirect URL**.
3. Paste `YOUR-URL/auth/slack/callback`, click **Add**, then **Save URLs**.

You no longer need ngrok for Slack when using the deployed site.

## 5. Try it

Open `YOUR-URL`, log in with Google, connect Slack, and schedule a test email.
Bull Board is at `YOUR-URL/admin/queues` (you must be logged in).

## 6. Let emails actually send (Starter plan)

1. In Render, open the `reachinbox` web service → **Settings** → **Instance Type**.
2. Choose **Starter** and confirm (Render asks for a card).

The service redeploys on its own. After that, emails are delivered to Ethereal and the
service no longer sleeps. To stop paying later, switch back to **Free** or delete the
Blueprint.

## Good to know

- **Updates**: every push to `main` redeploys automatically.
- **Logs**: `reachinbox` service → **Logs**. Startup prints `API listening on ...` and
  `email worker ready`.
- **Free Postgres expires after 30 days** on Render. For a longer-lived demo, upgrade it or
  create a free Neon database and put its connection string in `DATABASE_URL`.
- **Elasticsearch**: there is no free hosted option, so `ELASTICSEARCH_URL` is empty and
  search uses Postgres (`ILIKE`). To use a hosted Elasticsearch, set `ELASTICSEARCH_URL`
  in the service's **Environment** tab.
- **Environment variables you might change later** (service → **Environment**):
  `WORKER_CONCURRENCY`, `MIN_DELAY_BETWEEN_EMAILS_MS`, `MAX_EMAILS_PER_HOUR_PER_SENDER`.
  `API_URL`, `FRONTEND_URL` and `SLACK_REDIRECT_URI` default to the service's own Render
  URL, so leave them unset unless you add a custom domain.
