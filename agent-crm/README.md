# Agent CRM

A minimal internal ops CRM: agent presence/break tracking, a call log, a
ticket system, and a local cache of Nuport orders — all in one dashboard.

Runs as a single Node.js server (Express + SQLite). No build step, no
external services required to run it locally.

## Run it

```bash
npm install
cp .env.example .env
npm run seed      # loads demo data so the UI isn't empty on first run
npm start
```

Open http://localhost:3000

## What's fully working out of the box

- **Agents** — add agents, change status (online / on call / break / offline),
  and assign **skills/queues** (inbound, outbound, messaging) so routing and
  screen-pops can target the right people. Every status change is
  timestamped in `agent_status_log` for break-time reporting.
- **Customers (360 view)** — every order, call, ticket, and message auto-links
  to one customer record by phone number. Open a customer to see everything
  about them in one place, tag them (vip/repeat/etc), add notes.
- **Tickets** — create, assign, prioritize, change status, comment thread,
  linked to a customer/order/call.
- **Calls** — call log with duration, direction, status, recording link,
  IVR path taken, and which queue it belonged to.
- **Messages (unified inbox)** — one inbox for Facebook, Instagram, WhatsApp,
  and TikTok conversations, grouped by customer, with reply-in-thread.
- **Screen-pop on incoming calls** — real-time (WebSocket) popup showing
  caller name, tags, open ticket count, last order, and their IVR menu path,
  pushed to the agent's browser the moment a call starts ringing.
- **Click-to-call (CTI)** — endpoint ready for "click a number, phone dials
  it" — needs your VoIP provider's originate-call API (see below).
- **IVR path logging** — records which menu options a caller pressed before
  reaching an agent, shown on the call record and in the screen-pop.
- **Reports** — call volume by hour (answered vs missed), per-agent
  performance (calls handled, avg handle time, tickets resolved), and a
  missed-calls callback list.
- **Dashboard** — live counts: agents online/on break, calls today, missed
  calls, open/urgent tickets.

## What needs your credentials wired in

These integrations are built and structured, but need real endpoint
details from your side to go live — everything above works without them.

### 1. Nuport orders

You said you already have an API key + docs. Fill in:

- `.env` → `NUPORT_API_BASE` and `NUPORT_API_KEY`
- `integrations/nuport.js` → confirm the auth header format (`Authorization:
  Bearer <key>` is the placeholder — check your docs, some APIs use
  `X-API-KEY` instead) and the real `/v1/orders` path
- `routes/orders.js` → `mapNuportOrder()` — adjust the field names
  (`raw.customer_name`, `raw.status`, etc.) to match Nuport's actual JSON
  response shape

Once that's right, the "Sync from Nuport" button on the Orders tab pulls
orders into the local cache (`POST /api/orders/sync`), so the CRM stays fast
and ticket/call linking works even if Nuport is briefly unreachable.

### 2. Call data, IVR, and click-to-call (via your local VoIP/SIP trunk provider)

MicroSIP is just the softphone on each agent's PC — it has no API of its
own. Call records, IVR menu logic, and click-to-dial all live with
**whichever local VoIP/SIP trunk provider issues your agents' SIP
accounts**. Ask them for:

- Their CDR (call detail record) webhook format for completed calls, and
  whether they can also send a "ringing" event before the call is answered
  (needed for the screen-pop)
- Whether their IVR builder can POST to a webhook per menu selection (for
  IVR path logging), or whether it only offers its own menu builder
- Whether they expose an "originate call" / click-to-dial API

Then:

- Point their completed-call webhook at `POST https://your-server/api/calls/webhook`
- Point their ringing/pre-answer event at `POST https://your-server/api/calls/ringing`
  with `{ extension, phone_number }`
- Point their IVR menu webhook (if they have one) at `POST https://your-server/api/ivr/event`
  with `{ phone_number, digits_pressed, menu_node }`
- Edit `integrations/voip.js` → `FIELD_MAP` to match their CDR payload's
  field names, and fill in `clickToDial()` once you have their originate API

If your provider only offers a downloadable CDR file (CSV) rather than a
webhook, a small import script can reuse `normalizeCdrPayload()` from the
same file — ask and I'll write one once you know the export format.

### 3. Facebook / Instagram / WhatsApp

All three run through one Meta Graph API. To go live:

1. Create a Meta App at developers.facebook.com, add the Messenger,
   Instagram, and WhatsApp products
2. Set the webhook callback URL to `https://your-server/api/messages/webhook/meta`
   with a verify token — put that same token in `.env` as `META_VERIFY_TOKEN`
3. Subscribe to `messages` events for each product
4. Generate a Page Access Token (covers Messenger + Instagram) and a
   WhatsApp access token + phone_number_id, put them in `.env`

See `integrations/meta.js` for the exact env vars and any field-mapping
adjustments.

### 4. TikTok

Honest heads-up: TikTok's DM/business messaging API is invite-only, not
self-serve like Meta's — you'd need to apply through your TikTok
Business/Shop account manager first. `integrations/tiktok.js` is scaffolded
in the same shape as the Meta adapter so it's a quick drop-in once (if) you
get access, but treat it as non-functional until then.

### 5. IVR menu itself

The actual voice menu — audio prompts, DTMF handling, routing logic — has
to live on your VoIP provider's/PBX's IVR builder, not in this app. What's
built here only *logs* the path a caller took, for agent context.

## Project layout

```
server.js              Express app entrypoint
db/schema.sql           table definitions
db/seed.js               demo data
routes/                 REST API (agents, calls, tickets, orders, dashboard)
integrations/nuport.js  Nuport API client (needs your endpoint details)
integrations/voip.js     VoIP CDR webhook normalizer (needs your provider's field names)
public/                  frontend (vanilla HTML/CSS/JS, no build step)
```

## Deploying

Any small VPS works — this is a single Node process + a SQLite file, no
separate database server needed. Put it behind Nginx with a domain + SSL,
run it with `pm2` or a systemd service so it restarts on reboot, and open
whatever port your VoIP provider needs to reach `/api/calls/webhook`.

## Notes

- Loven Mart and Glozzy orders are kept in the same `orders` table but
  tagged by `brand`, so they can be filtered separately (`?brand=Loven+Mart`)
  and never get mixed together in reporting.
- Auth/login isn't built yet — this version assumes it's run on your
  internal network only. Say the word if you want agent login + permissions
  added next.
