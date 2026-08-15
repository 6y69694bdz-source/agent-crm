const express = require('express');
const db = require('../db/db');
const { normalizeCdrPayload, clickToDial } = require('../integrations/voip');
const { findOrCreateCustomer, normalizePhone } = require('../db/customers-helper');

const router = express.Router();

router.get('/', (req, res) => {
  const { agent_id, status, limit } = req.query;
  let sql = `
    SELECT calls.*, agents.name AS agent_name, customers.name AS customer_name, customers.tags AS customer_tags
    FROM calls
    LEFT JOIN agents ON agents.id = calls.agent_id
    LEFT JOIN customers ON customers.id = calls.customer_id
    WHERE 1=1`;
  const params = [];
  if (agent_id) { sql += ` AND calls.agent_id = ?`; params.push(agent_id); }
  if (status) { sql += ` AND calls.status = ?`; params.push(status); }
  sql += ` ORDER BY calls.started_at DESC LIMIT ?`;
  params.push(Number(limit) || 100);
  res.json(db.prepare(sql).all(...params));
});

// Manual call log entry (e.g. an agent logging an outbound call by hand)
router.post('/', (req, res) => {
  const { agent_id, direction, phone_number, duration_seconds, status, recording_url, order_id, queue } = req.body;
  const customer_id = findOrCreateCustomer(phone_number, null);
  const info = db
    .prepare(
      `INSERT INTO calls (agent_id, customer_id, direction, phone_number, duration_seconds, status, recording_url, order_id, queue)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    .run(agent_id || null, customer_id, direction || 'inbound', phone_number || null, duration_seconds || 0,
      status || 'completed', recording_url || null, order_id || null, queue || direction || 'inbound');
  res.status(201).json(db.prepare(`SELECT * FROM calls WHERE id = ?`).get(info.lastInsertRowid));
});

// Real-time screen-pop: your VoIP provider should hit this the moment a
// call starts RINGING (before it's answered) so the agent sees who's
// calling before they pick up. Looks up the customer, pulls their recent
// IVR menu path and order/ticket history, and pushes it over WebSocket to
// whichever agent owns that extension.
router.post('/ringing', (req, res) => {
  const { extension, phone_number } = req.body;
  if (!phone_number) return res.status(400).json({ error: 'phone_number is required' });

  const phone = normalizePhone(phone_number);
  const customer = db.prepare(`SELECT * FROM customers WHERE phone = ?`).get(phone);
  const recentIvr = db
    .prepare(`SELECT * FROM ivr_events WHERE phone_number = ? ORDER BY created_at DESC LIMIT 5`)
    .all(phone);
  const openTickets = customer
    ? db.prepare(`SELECT COUNT(*) AS n FROM tickets WHERE customer_id = ? AND status IN ('open','in_progress')`).get(customer.id).n
    : 0;
  const lastOrder = customer
    ? db.prepare(`SELECT order_number, status, brand FROM orders WHERE customer_id = ? ORDER BY synced_at DESC LIMIT 1`).get(customer.id)
    : null;

  const payload = {
    phone_number: phone,
    extension: extension || null,
    customer: customer || { name: null, tags: null, phone },
    open_tickets: openTickets,
    last_order: lastOrder || null,
    ivr_path: recentIvr,
  };

  const io = req.app.get('io');
  if (io) {
    if (extension) io.to(`ext:${extension}`).emit('incoming-call', payload);
    else io.emit('incoming-call', payload); // no extension given — broadcast to whoever's listening
  }
  res.json({ ok: true, pushed: Boolean(io) });
});

// Webhook target for your VoIP/SIP trunk provider to POST CDRs to as calls end.
// Configure this URL (https://your-server/api/calls/webhook) in their dashboard.
// See integrations/voip.js to match their payload's field names.
router.post('/webhook', (req, res) => {
  try {
    const normalized = normalizeCdrPayload(req.body);

    if (normalized.external_cdr_id) {
      const existing = db
        .prepare(`SELECT id FROM calls WHERE external_cdr_id = ?`)
        .get(normalized.external_cdr_id);
      if (existing) return res.status(200).json({ ok: true, deduped: true });
    }

    const agent = normalized.extension
      ? db.prepare(`SELECT id FROM agents WHERE phone_extension = ?`).get(normalized.extension)
      : null;
    const customer_id = findOrCreateCustomer(normalized.phone_number, null);

    // If this caller navigated an IVR menu recently, fold that path onto the call record.
    const ivrTrail = db
      .prepare(`SELECT menu_node, digits_pressed FROM ivr_events WHERE phone_number = ? AND external_call_id IS NULL ORDER BY created_at ASC LIMIT 10`)
      .all(normalizePhone(normalized.phone_number));
    const ivrPath = ivrTrail.map((e) => `${e.menu_node}:${e.digits_pressed}`).join('>') || null;

    const info = db
      .prepare(
        `INSERT INTO calls (agent_id, customer_id, direction, phone_number, duration_seconds, status, recording_url, external_cdr_id, ivr_path, queue, started_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        agent ? agent.id : null,
        customer_id,
        normalized.direction,
        normalized.phone_number,
        normalized.duration_seconds,
        normalized.status,
        normalized.recording_url,
        normalized.external_cdr_id,
        ivrPath,
        normalized.direction,
        normalized.started_at
      );

    if (ivrTrail.length) {
      db.prepare(`UPDATE ivr_events SET external_call_id = ? WHERE phone_number = ? AND external_call_id IS NULL`)
        .run(normalized.external_cdr_id, normalizePhone(normalized.phone_number));
    }

    res.status(201).json({ ok: true, call_id: info.lastInsertRowid });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Click-to-call: agent clicks a phone number in the CRM, this asks the
// VoIP provider to originate the call to that agent's extension. See
// integrations/voip.js clickToDial() — needs your provider's originate API.
router.post('/click-to-dial', async (req, res) => {
  const { extension, phone_number } = req.body;
  if (!extension || !phone_number) return res.status(400).json({ error: 'extension and phone_number are required' });
  try {
    const result = await clickToDial(extension, phone_number);
    res.json({ ok: true, result });
  } catch (err) {
    res.status(501).json({ error: err.message });
  }
});

module.exports = router;
