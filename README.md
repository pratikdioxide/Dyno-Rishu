# Dyno — Global Real-Time Chat

**Dyno** is a pure black-and-white (`#000000` / `#ffffff`), multi-user global chat web application built with **React, Vite, TypeScript, Supabase, and Vercel Serverless Functions**.

---

## Features

- **Monochrome Black & White Theme** — Pure `#000000` canvas with crisp `#ffffff` surfaces, contrast-tuned message bubbles, and custom black-and-white Dyno branding.
- **Sign Up & Sign In (Username or Email)** — Users create an account with full name, unique username, email, and password, and can sign in using **either their username or email** plus password.
- **Single Global Chat Room** — Every authenticated member joins one shared global chat with live presence, online member directory, multi-user typing indicators, sender avatars, replies, emoji reactions, media sharing (images, GIFs, videos, voice notes, files), and interactive multiplayer mini-games (`/rps`, `/ttt`, `/chess`, `/leaderboard`).
- **First-User-Only Admin Panel** — The very first registered user is atomically granted `is_admin = true` at the database level. Only this founder account sees the Admin Panel (member mute/unmute, ban/unban, clear chat, storage overview, and Discord archive backup).
- **User Profile & Account Settings** — Every user can update their profile picture (upload or URL), display name, username, email address, and password directly inside the app.
- **Video Call ("Coming soon")** — Displayed in the header as a disabled **Coming soon** control.
- **Full Serverless Vercel Architecture** — Static Vite SPA + zero-config Vercel Serverless API routes (`/api/*`) including native Discord backup for messages, images, GIFs, videos, audio, and files.

---

## 1. Supabase Setup

1. Create a new project at [supabase.com](https://supabase.com).
2. **Automatic Migrations on Vercel Deploy (Recommended):**
   - In Supabase Dashboard -> **Connect** -> **Session Pooler** (port `5432`), copy the PostgreSQL URI and add it as `DATABASE_URL` in **Vercel -> Settings -> Environment Variables**.
   - Every Vercel deploy runs `npm run build`, which automatically applies any pending SQL files in `supabase/migrations/` (tracked in `public._dyno_migrations`) before building the app.
   - *(Alternatively, you can run `supabase/migrations/20260815000000_dyno_multiuser.sql`, `20260816000000_keepalive_pings.sql`, and `20260817000000_auto_confirm_signup.sql` manually in the Supabase SQL Editor.)*
   
   This migration creates:
   - `public.profiles` with an atomic advisory-lock trigger so **only the 1st signed-up user** receives `is_admin = true` (and prevents any client from elevating `is_admin`).
   - `public.resolve_login_email(identifier text)` RPC enabling login via **username or email**.
   - Automatic email sync trigger (`handle_user_email_updated`) when a user updates their email in Profile Settings.
   - Storage buckets: `avatars`, `chat-images`, and `chat-files` with authenticated upload/read policies.
3. In **Database -> Replication**, ensure Realtime is enabled for:
   - `messages`
   - `message_reactions`
   - `profiles`
   - `game_sessions`
   - `game_scores`
   - `mute_status`
   - `banned_users`
4. In **Authentication -> Providers -> Email**, keep Email/Password enabled and toggle **Confirm email** **OFF** (or run `20260817000000_auto_confirm_signup.sql` / set `SUPABASE_SERVICE_ROLE_KEY` on Vercel) so users sign in immediately on sign-up without email verification.
5. Copy your **Project URL** and **anon public key** from **Settings -> API**.

---

## 2. Discord Backup Setup Guide (Messages, Images, Videos, Audio & Files)

Dyno includes a built-in **Vercel Serverless Discord Backup API** (`/api/discord-backup`) that automatically backs up every new message and attachment in real time, and lets the Admin trigger a full historical archive backup at any time.

### What Gets Backed Up
- **Text messages** (sender name, `@username`, timestamp, reply context, and message content)
- **Images & GIFs** (downloaded from storage and uploaded natively as Discord image attachments)
- **Videos** (uploaded natively as playable Discord video attachments up to 24 MB; larger videos automatically include a rich embed + direct download link)
- **Voice notes & Audio** (uploaded natively as playable Discord audio attachments)
- **Documents & Files** (PDFs, ZIPs, code, spreadsheets, etc. uploaded natively as Discord file attachments)

### Step-by-Step Discord Webhook Configuration

1. **Create a Discord Server (or use an existing private server)**
   - In Discord, click **+** on the left sidebar -> **Create My Own** -> **For me and my friends** -> name it e.g. `Dyno Backups`.

2. **Create Backup Channel(s)**
   - **Minimum setup (1 channel):** Create a text channel called `#dyno-backup`. All messages, images, videos, voice notes, MP3 audio, and files will be backed up here.
   - **Recommended split-channel setup:** Create separate channels so every media type has its own clean feed alongside the main chat channel:
     - `#chat-backup` — all messages + master feed (`DISCORD_WEBHOOK_URL`)
     - `#images-backup` — photos, GIFs & stickers (`DISCORD_IMAGES_WEBHOOK_URL`)
     - `#videos-backup` — videos (`DISCORD_VIDEOS_WEBHOOK_URL`)
     - `#voice-backup` — voice messages, MP3s & audio files (`DISCORD_AUDIO_WEBHOOK_URL`)
     - `#files-backup` — PDFs, ZIPs, documents & other files (`DISCORD_FILES_WEBHOOK_URL`)

3. **Create Webhook URL(s)**
   - Hover over each backup channel and click the **Edit Channel** (gear) icon.
   - Go to **Integrations** -> **Webhooks** -> **New Webhook**.
   - Name it (e.g. `Dyno Voice Backup`) and click **Copy Webhook URL**.
   - Repeat for each channel you want enabled.

4. **Add Environment Variables (Server-Side Only)**
   Add the copied webhook URL(s) to your `.env` (local) and **Vercel Project Settings -> Environment Variables** (production):

   ```bash
   # Primary channel — receives all chat messages & media
   DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/YOUR_ID/YOUR_TOKEN

   # Separate dedicated channels by media type
   DISCORD_IMAGES_WEBHOOK_URL=https://discord.com/api/webhooks/...
   DISCORD_VIDEOS_WEBHOOK_URL=https://discord.com/api/webhooks/...
   DISCORD_AUDIO_WEBHOOK_URL=https://discord.com/api/webhooks/...
   DISCORD_FILES_WEBHOOK_URL=https://discord.com/api/webhooks/...
   ```

   > **Security Note:** Never prefix your Discord webhook URLs with `VITE_`. Keeping them as server-only variables (`DISCORD_WEBHOOK_URL`, etc.) ensures they are never exposed in the browser bundle. Every request to `/api/discord-backup` also verifies the caller's Supabase JWT before forwarding anything to Discord.

5. **Verify Live & Full Archive Backups**
   - **Automatic real-time backup:** Send any text message, photo, video, voice note, or file in Dyno. Within a second, it will appear in your Discord backup channel with the native media attachment.
   - **Full chat archive backup (Admin only):** Open the **Admin Panel** (available to the 1st registered user) and click **Backup All to Discord**, or type `/backup` in chat. Dyno will export every message and media attachment in chronological order with automatic Discord rate-limit handling.

---

## 3. Deploying Serverless on Vercel

Dyno is pre-configured in `vercel.json` for zero-config full serverless deployment:
- **Build Command:** `npm run build`
- **Output Directory:** `dist/public`
- **API Routes:** `/api/discord-backup`, `/api/ai-reply`, `/api/ai-image`, `/api/pinterest-preview` run automatically as Vercel Serverless Functions.
- **SPA Routing:** Non-API paths rewrite cleanly to `/index.html`.

### Deploy Steps
1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. Add the environment variables below under **Settings -> Environment Variables**:

| Variable | Required | Scope | Description |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes | Client & Server | Your Supabase project URL (`https://xxxx.supabase.co`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes | Client & Server | Your Supabase `anon` public API key |
| `DATABASE_URL` | Recommended | Build / Server only | Supabase **Session Pooler** Postgres URI (port `5432`) to auto-run SQL migrations on every Vercel deploy |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional | Server only | Enables zero-verification instant sign-up via `/api/signup` even if Confirm Email is ON in Supabase |
| `DISCORD_WEBHOOK_URL` | Recommended | Server only | Primary Discord Webhook URL for backing up all messages & media |
| `DISCORD_IMAGES_WEBHOOK_URL` | Optional | Server only | Dedicated Discord Webhook URL for image/GIF/sticker backups |
| `DISCORD_VIDEOS_WEBHOOK_URL` | Optional | Server only | Dedicated Discord Webhook URL for video backups |
| `DISCORD_AUDIO_WEBHOOK_URL` | Optional | Server only | Dedicated Discord Webhook URL for voice messages, MP3 & audio backups |
| `DISCORD_FILES_WEBHOOK_URL` | Optional | Server only | Dedicated Discord Webhook URL for PDF, ZIP & document backups |
| `VITE_GIPHY_API_KEY` | Optional | Client | Enables GIF & Sticker search in the emoji picker |
| `GROQ_API_KEY` / `OPENAI_API_KEY` | Optional | Server only | Enables `@ai` replies in `/api/ai-reply` |
| `HF_API_KEY` | Optional | Server only | Enables `@ai-image` generation in `/api/ai-image` |
| `PING_SECRET` | Optional | Server only | Optional token required on `/api/ping?token=...` for UptimeRobot |

4. Click **Deploy**. Your Dyno instance will be live globally on Vercel's serverless infrastructure.

---

## 4. Local Development

```bash
# 1. Install dependencies
npm install

# 2. Copy environment template and fill in your Supabase & Discord values
cp .env.example .env

# 3. Start the local dev server (includes /api/* middleware on port 3000)
npm run dev
```

Open `http://localhost:3000`, create the first account (which automatically becomes the sole Admin), and start chatting.

---

## 5. Keep Supabase Alive with UptimeRobot (`/api/ping`)

Supabase free-tier projects pause after 7 days of database inactivity. Dyno includes a dedicated serverless endpoint (`/api/ping`) backed by `public.keepalive_pings` that records each ping and **automatically deletes older rows so only the 10 most recent pings stay in the table**.

### Setup Steps
1. Run `supabase/migrations/20260816000000_keepalive_pings.sql` in your Supabase SQL Editor.
2. Go to [uptimerobot.com](https://uptimerobot.com) -> **Add New Monitor**:
   - **Monitor Type:** `HTTP(s)`
   - **Friendly Name:** `Dyno Supabase Keep-Alive`
   - **URL:**
     - Default: `https://YOUR-VERCEL-DOMAIN.vercel.app/api/ping`
     - With optional `PING_SECRET` set on Vercel: `https://YOUR-VERCEL-DOMAIN.vercel.app/api/ping?token=YOUR_PING_SECRET`
   - **Monitoring Interval:** `5 minutes` (or up to `24 hours`)
3. Save the monitor. Each ping writes 1 row into `keepalive_pings`, fires the database trim trigger to keep strictly the newest 10 rows, and returns `200 OK` with `{ "ok": true, "status": "alive", "rows_kept": ... }`.
