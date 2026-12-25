# Rempit-mcp — Engineering Blueprint (v1)

> Self-hosted, \$0–\$5/month social post scheduler (Buffer clone) with a **Buffer-style Web UI** and an **MCP Server** so **Claude Code** can schedule posts to **Facebook Pages**, **Instagram**, **Threads**, and **TikTok**.

---

## 1. Scope (v1)

- **Media:** Single image or video + text per post (no multi-image carousels in v1).
- **Platforms:**
  1. **Facebook Pages** (Meta Graph API)
  2. **Instagram Business / Creator** (Instagram Graph API — `image/jpeg` and `video/mp4` only)
  3. **Threads** (Threads API — max 500 chars)
  4. **TikTok** (TikTok Content Posting API — `inbox_draft` via `video.upload` + `direct_post` via `video.publish`)
- **Interfaces:**
  - `web/` — Cloudflare Pages (React + Vite + TypeScript + Tailwind) for OAuth connection + visual queue/calendar/composer.
  - `functions/` — Firebase Cloud Functions v2 + Firestore + Cloudflare R2 + 2 `onSchedule` jobs.
  - `mcp/` — Local stdio MCP server for Claude Code (`list_accounts`, `upload_media`, `schedule_post`, `list_posts`, `get_post`, `retry_post`, `delete_post`).

---

## 2. Critical Platform Rules

1. **Direct-to-R2 Uploads Only:** `POST /getUploadUrl` returns a presigned R2 `PUT` URL with signed `ContentLength` and `ContentType` (images <= 8 MB, videos <= 250 MB). Cloud Functions never proxy raw media.
2. **Stateless Container Polling (IG, Threads, TikTok):** Never block with `sleep()`. Tick 1 creates the container/publish job (`status = 'polling'`); subsequent 1-minute `publishCron` ticks check status and publish when `FINISHED`.
3. **TikTok "Private Until Audited" Rule:** Unaudited apps force `direct_post` to `SELF_ONLY`. Default to `inbox_draft` (`video.upload`) so posts land directly in TikTok Drafts without an audit.
4. **Separate Threads Credentials:** `THREADS_APP_ID` / `THREADS_APP_SECRET` are separate from `META_APP_ID` / `META_APP_SECRET`.
5. **Token Refresh:**
   - `maintCron` (`0 3 * * *`) refreshes Meta tokens (< 10 days remaining), TikTok tokens (24h TTL), and cleans up R2 objects 24h after all targets publish (plus 7d orphan cleanup).
   - `publishCron` (`* * * * *`) also performs a **lazy TikTok token refresh** if `tokenExpiresAt < now + 2h`.
6. **Max 2 `onSchedule` Jobs:** `publishCron` and `maintCron` only.

---

## 3. Repository Layout

```text
Rempit-mcp/
├── web/                  # Vite + React + TS + Tailwind (Cloudflare Pages)
├── functions/            # Firebase Cloud Functions v2 (TypeScript)
├── mcp/                  # MCP server (stdio) for Claude Code
├── firebase.json
├── firestore.rules
├── firestore.indexes.json
└── PROJECT_BLUEPRINT.md
```
