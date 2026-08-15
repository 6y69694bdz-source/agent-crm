-- Agent CRM schema

CREATE TABLE IF NOT EXISTS agents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone_extension TEXT,
  role TEXT DEFAULT 'agent',           -- agent | supervisor | admin
  status TEXT DEFAULT 'offline',       -- online | on_call | break | offline
  skills TEXT DEFAULT 'inbound',       -- comma-separated: inbound, outbound, messaging
  avatar_color TEXT DEFAULT '#4C9A8C',
  created_at TEXT DEFAULT (datetime('now'))
);

-- Every status change is logged so break time / online time / on-call time can be reported on
CREATE TABLE IF NOT EXISTS agent_status_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id INTEGER NOT NULL REFERENCES agents(id),
  status TEXT NOT NULL,                -- online | on_call | break | offline
  reason TEXT,                          -- e.g. "lunch", "prayer", "technical" for break entries
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at TEXT
);

CREATE TABLE IF NOT EXISTS calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id INTEGER REFERENCES agents(id),
  customer_id INTEGER REFERENCES customers(id),
  direction TEXT DEFAULT 'inbound',    -- inbound | outbound
  phone_number TEXT,
  duration_seconds INTEGER DEFAULT 0,
  status TEXT DEFAULT 'completed',     -- completed | missed | voicemail | failed
  recording_url TEXT,
  order_id INTEGER REFERENCES orders(id),
  external_cdr_id TEXT,                -- ID from the VoIP/SIP trunk provider, for de-duping webhook imports
  ivr_path TEXT,                        -- e.g. "main_menu:2>order_status" \u2014 filled from ivr_events if matched
  queue TEXT,                           -- inbound | outbound, which agent pool this call belongs to
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER REFERENCES customers(id),
  nuport_order_id TEXT UNIQUE,
  order_number TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  status TEXT,                          -- mirrors Nuport's order status text
  total_amount REAL,
  courier TEXT,
  brand TEXT,                           -- Loven Mart | Glozzy \u2014 kept separate, never mixed
  synced_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER REFERENCES customers(id),
  subject TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'open',           -- open | in_progress | resolved | closed
  priority TEXT DEFAULT 'normal',       -- low | normal | high | urgent
  agent_id INTEGER REFERENCES agents(id),      -- assignee
  order_id INTEGER REFERENCES orders(id),
  call_id INTEGER REFERENCES calls(id),
  customer_phone TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ticket_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL REFERENCES tickets(id),
  agent_id INTEGER REFERENCES agents(id),
  comment TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

-- One record per real person, keyed by phone number. Orders, calls,
-- tickets and messages all resolve to a customer_id so an agent can see
-- everything about one person in one place regardless of channel.
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT UNIQUE NOT NULL,
  name TEXT,
  email TEXT,
  tags TEXT,                            -- comma-separated: vip, repeat, blacklist, ...
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- A conversation thread on one channel with one customer (a Messenger
-- thread, an IG DM thread, a WhatsApp chat, a TikTok DM thread).
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER REFERENCES customers(id),
  channel TEXT NOT NULL,                -- facebook | instagram | whatsapp | tiktok
  channel_thread_id TEXT,               -- the platform's own conversation/PSID id
  status TEXT DEFAULT 'open',           -- open | resolved
  assigned_agent_id INTEGER REFERENCES agents(id),
  last_message_at TEXT DEFAULT (datetime('now')),
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id),
  direction TEXT NOT NULL,              -- inbound | outbound
  sender_name TEXT,
  body TEXT,
  attachment_url TEXT,
  external_message_id TEXT,             -- platform's message id, for de-duping webhook retries
  created_at TEXT DEFAULT (datetime('now'))
);

-- Logs the menu path a caller took in your PBX/provider's IVR before the
-- call reached an agent (e.g. "pressed 2 for order status"). The IVR menu
-- itself runs on the provider/PBX side \u2014 this just records what happened
-- so agents have context. See integrations/README notes.
CREATE TABLE IF NOT EXISTS ivr_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone_number TEXT,
  digits_pressed TEXT,
  menu_node TEXT,                       -- e.g. "main_menu", "order_status", "agent_transfer"
  external_call_id TEXT,                -- ties back to calls.external_cdr_id once the call record lands
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_conversations_customer ON conversations(customer_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_ivr_phone ON ivr_events(phone_number);
CREATE INDEX IF NOT EXISTS idx_calls_agent ON calls(agent_id);
CREATE INDEX IF NOT EXISTS idx_calls_started ON calls(started_at);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_status_log_agent ON agent_status_log(agent_id);
CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders(customer_phone);
