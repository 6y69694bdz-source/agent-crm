const express = require('express');
const db = require('../db/db');
const { findOrCreateCustomer } = require('../db/customers-helper');
const meta = require('../integrations/meta');
const tiktok = require('../integrations/tiktok');

const router = express.Router();

router.get('/conversations', (req, res) => {
  const { channel, status, agent_id } = req.query;
  let sql = `
    SELECT conversations.*, customers.name AS customer_name, customers.phone AS customer_phone,
           agents.name AS agent_name,
           (SELECT body FROM messages WHERE conversation_id = conversations.id ORDER BY created_at DESC LIMIT 1) AS last_message
    FROM conversations
    LEFT JOIN customers ON customers.id = conversations.customer_id
    LEFT JOIN agents ON agents.id = conversations.assigned_agent_id
    WHERE 1=1`;
  const params = [];
  if (channel) { sql += ` AND conversations.channel = ?`; params.push(channel); }
  if (status) { sql += ` AND conversations.status = ?`; params.push(status); }
  if (agent_id) { sql += ` AND conversations.assigned_agent_id = ?`; params.push(agent_id); }
  sql += ` ORDER BY conversations.last_message_at DESC LIMIT 200`;
  res.json(db.prepare(sql).all(...params));
});

router.get('/conversations/:id', (req, res) => {
  const convo = db.prepare(`
      SELECT conversations.*, customers.name AS customer_name, customers.phone AS customer_phone
      FROM conversations LEFT JOIN customers ON customers.id = conversations.customer_id
      WHERE conversations.id = ?`).get(req.params.id);
  if (!convo) return res.status(404).json({ error: 'not found' });
  const messages = db.prepare(`SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC`).all(req.params.id);
  res.json({ ...convo, messages });
});

router.patch('/conversations/:id', (req, res) => {
  const { status, assigned_agent_id } = req.body;
  const updates = [];
  const params = [];
  if (status !== undefined) { updates.push('status = ?'); params.push(status); }
  if (assigned_agent_id !== undefined) { updates.push('assigned_agent_id = ?'); params.push(assigned_agent_id); }
  if (!updates.length) return res.status(400).json({ error: 'no fields to update' });
  params.push(req.params.id);
  db.prepare(`UPDATE conversations SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  res.json(db.prepare(`SELECT * FROM conversations WHERE id = ?`).get(req.params.id));
});

// Send an outbound reply on an existing conversation thread.
router.post('/conversations/:id/reply', async (req, res) => {
  const { body, agent_id } = req.body;
  if (!body) return res.status(400).json({ error: 'body is required' });
  const convo = db.prepare(`SELECT * FROM conversations WHERE id = ?`).get(req.params.id);
  if (!convo) return res.status(404).json({ error: 'not found' });

  try {
    const adapter = convo.channel === 'tiktok' ? tiktok : meta;
    await adapter.sendMessage(convo.channel, convo.channel_thread_id, body);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }

  const info = db.prepare(
    `INSERT INTO messages (conversation_id, direction, sender_name, body) VALUES (?, 'outbound', ?, ?)`
  ).run(convo.id, 'agent', body);
  db.prepare(`UPDATE conversations SET last_message_at = datetime('now') WHERE id = ?`).run(convo.id);

  res.status(201).json(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(info.lastInsertRowid));
});

function ingestEvents(events, req) {
  const io = req.app.get('io');
  for (const evt of events) {
    if (!evt.body && !evt.attachment_url) continue;

    const customerId = evt.phone ? findOrCreateCustomer(evt.phone, evt.sender_name) : null;

    let convo = db.prepare(
      `SELECT * FROM conversations WHERE channel = ? AND channel_thread_id = ?`
    ).get(evt.channel, evt.channel_thread_id);

    if (!convo) {
      const info = db.prepare(
        `INSERT INTO conversations (customer_id, channel, channel_thread_id, status) VALUES (?,?,?, 'open')`
      ).run(customerId, evt.channel, evt.channel_thread_id);
      convo = db.prepare(`SELECT * FROM conversations WHERE id = ?`).get(info.lastInsertRowid);
    } else {
      db.prepare(`UPDATE conversations SET status = 'open', last_message_at = datetime('now') WHERE id = ?`).run(convo.id);
    }

    db.prepare(
      `INSERT INTO messages (conversation_id, direction, sender_name, body, attachment_url, external_message_id)
       VALUES (?, 'inbound', ?, ?, ?, ?)`
    ).run(convo.id, evt.sender_name, evt.body, evt.attachment_url, evt.external_message_id);

    if (io) io.emit('new-message', { conversation_id: convo.id, channel: evt.channel });
  }
}

// Meta webhook (Facebook Messenger + Instagram DM + WhatsApp share this)
router.get('/webhook/meta', (req, res) => {
  if (meta.verifyWebhook(req.query)) return res.status(200).send(req.query['hub.challenge']);
  res.sendStatus(403);
});

router.post('/webhook/meta', (req, res) => {
  try {
    ingestEvents(meta.parseIncomingEvents(req.body), req);
    res.sendStatus(200); // Meta requires a fast 200 regardless of processing outcome
  } catch (err) {
    console.error('meta webhook error', err);
    res.sendStatus(200);
  }
});

// TikTok webhook — see integrations/tiktok.js for the access caveat
router.post('/webhook/tiktok', (req, res) => {
  try {
    if (!tiktok.verifyWebhookSignature(req)) return res.sendStatus(403);
    ingestEvents(tiktok.parseIncomingEvents(req.body), req);
    res.sendStatus(200);
  } catch (err) {
    console.error('tiktok webhook error', err);
    res.sendStatus(200);
  }
});

module.exports = router;
