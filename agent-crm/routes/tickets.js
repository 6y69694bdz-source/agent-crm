const express = require('express');
const db = require('../db/db');
const { findOrCreateCustomer } = require('../db/customers-helper');

const router = express.Router();

router.get('/', (req, res) => {
  const { status, agent_id } = req.query;
  let sql = `
    SELECT tickets.*, agents.name AS agent_name, orders.order_number, orders.brand
    FROM tickets
    LEFT JOIN agents ON agents.id = tickets.agent_id
    LEFT JOIN orders ON orders.id = tickets.order_id
    WHERE 1=1`;
  const params = [];
  if (status) { sql += ` AND tickets.status = ?`; params.push(status); }
  if (agent_id) { sql += ` AND tickets.agent_id = ?`; params.push(agent_id); }
  sql += ` ORDER BY
    CASE tickets.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
    tickets.created_at DESC`;
  res.json(db.prepare(sql).all(...params));
});

router.get('/:id', (req, res) => {
  const ticket = db.prepare(`SELECT * FROM tickets WHERE id = ?`).get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'not found' });
  const comments = db
    .prepare(
      `SELECT ticket_comments.*, agents.name AS agent_name
       FROM ticket_comments LEFT JOIN agents ON agents.id = ticket_comments.agent_id
       WHERE ticket_id = ? ORDER BY created_at ASC`
    )
    .all(req.params.id);
  res.json({ ...ticket, comments });
});

router.post('/', (req, res) => {
  const { subject, description, priority, agent_id, order_id, call_id, customer_phone } = req.body;
  if (!subject) return res.status(400).json({ error: 'subject is required' });
  const customer_id = customer_phone ? findOrCreateCustomer(customer_phone, null) : null;
  const info = db
    .prepare(
      `INSERT INTO tickets (subject, description, priority, agent_id, order_id, call_id, customer_phone, customer_id)
       VALUES (?,?,?,?,?,?,?,?)`
    )
    .run(subject, description || null, priority || 'normal', agent_id || null, order_id || null,
      call_id || null, customer_phone || null, customer_id);
  res.status(201).json(db.prepare(`SELECT * FROM tickets WHERE id = ?`).get(info.lastInsertRowid));
});

router.patch('/:id', (req, res) => {
  const ticket = db.prepare(`SELECT * FROM tickets WHERE id = ?`).get(req.params.id);
  if (!ticket) return res.status(404).json({ error: 'not found' });
  const fields = ['subject', 'description', 'status', 'priority', 'agent_id', 'order_id'];
  const updates = [];
  const params = [];
  for (const f of fields) {
    if (req.body[f] !== undefined) { updates.push(`${f} = ?`); params.push(req.body[f]); }
  }
  if (!updates.length) return res.status(400).json({ error: 'no fields to update' });
  params.push(req.params.id);
  db.prepare(`UPDATE tickets SET ${updates.join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...params);
  res.json(db.prepare(`SELECT * FROM tickets WHERE id = ?`).get(req.params.id));
});

router.post('/:id/comments', (req, res) => {
  const { agent_id, comment } = req.body;
  if (!comment) return res.status(400).json({ error: 'comment is required' });
  const info = db
    .prepare(`INSERT INTO ticket_comments (ticket_id, agent_id, comment) VALUES (?,?,?)`)
    .run(req.params.id, agent_id || null, comment);
  db.prepare(`UPDATE tickets SET updated_at = datetime('now') WHERE id = ?`).run(req.params.id);
  res.status(201).json(db.prepare(`SELECT * FROM ticket_comments WHERE id = ?`).get(info.lastInsertRowid));
});

module.exports = router;
