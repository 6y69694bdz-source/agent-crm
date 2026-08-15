# Deploying so agents open it from a real URL

Pick one. Both give you `https://something.com` that any agent's browser
can reach, and both let your VoIP provider / Meta / Nuport webhooks reach
`/api/...` on your server, which they can't do against `localhost`.

---

## Option A — Fly.io (fastest, has a Singapore region, good free allowance)

```bash
# 1. install the CLI (once)
curl -L https://fly.io/install.sh | sh

# 2. from inside the agent-crm folder
fly auth login
fly launch --no-deploy        # pick a unique app name when asked; it reads fly.toml
fly volumes create crm_data --size 1 --region sin   # persistent disk for the SQLite file
fly deploy

# 3. set your secrets (Nuport, Meta, etc — never commit these)
fly secrets set NUPORT_API_BASE=... NUPORT_API_KEY=... META_VERIFY_TOKEN=... META_PAGE_ACCESS_TOKEN=... WHATSAPP_ACCESS_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=...

# 4. seed demo data once (optional)
fly ssh console -C "npm run seed"
```

You'll get a URL like `https://your-agent-crm.fly.dev` — that's what goes
into your VoIP provider's webhook settings, Meta's webhook callback URL,
and what agents open in their browser.

---

## Option B — Your own VPS (if you already run one for Loven Mart/Glozzy)

```bash
# on the VPS, with Node 20+ and git installed
git clone <wherever you push this repo>
cd agent-crm
npm install --omit=dev
cp .env.example .env        # fill in real values
npm run seed                # optional, demo data

# run it persistently with pm2
npm install -g pm2
pm2 start server.js --name agent-crm
pm2 save
pm2 startup                 # follow the printed command so it survives reboots
```

Then put Nginx in front of it as a reverse proxy so it's on port 443 with
SSL, e.g.:

```nginx
server {
  server_name crm.yourdomain.com;
  location / {
    proxy_pass http://localhost:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;   # required for the WebSocket screen-pop
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
  }
}
```

Get a free cert with `sudo certbot --nginx -d crm.yourdomain.com`.

---

## After it's live

- Put `https://crm.yourdomain.com/api/calls/webhook` and `/api/calls/ringing`
  into your VoIP provider's CDR/event webhook settings.
- Put `https://crm.yourdomain.com/api/messages/webhook/meta` as the callback
  URL in your Meta App's webhook settings, with the same value you set for
  `META_VERIFY_TOKEN`.
- Agents just open the URL in Chrome/Edge — nothing to install on their end.
