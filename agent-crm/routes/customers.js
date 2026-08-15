const express = require('express');
const db = require('../db/db');
const { findOrCreateCustomer, normalizePhone } = require('../db/customers-helper');

const router = express.Router();

router.get('/', (req, res) => {
  const { q } = req.query;
  let sql = `SELECT * FROM customers WHERE 1=1`;
  const params = [];
  if (q) { sql += ` AND (phone LIKE ? OR name LIKE ?)`; params.push(`%${q}%`, `%${q}%`); }
  sql += ` ORDER BY updated_at DESC LIMIT 100`;
  res.json(db.prepare(sql).all(...params));
});

router.post('/', (req, res) => {
  const { phone, name, email, tags, notes } = req.body;
  const normalized = normalizePhone(phone);
  if (!normalized) return res.status(400).json({ error: 'a valid phone is required' });
  const id = findOrCreateCustomer(normalized, name);
  if (email || tags || notes) {
    db.prepare(`UPDATE customers SET email = COALESCE(?, email), tags = COALESCE(?, tags), notes = COALESCE(?, notes), updated_at = datetime('now') WHERE id = ?`)
      .run(email || null, tags || null, notes || null, id);
  }
  res.status(201).json(db.prepare(`SELECT * FROM customers WHERE id = ?`).get(id));
});

router.patch('/:id', (req, res) => {
  const c = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(req.params.id);
  if (!c) return res.status(404).json({ error: 'not found' });
  const fields = ['name', 'email', 'tags', 'notes'];
  const updates = [];
  const params = [];
  for (const f of fields) {
    if (req.body[f] !== undefined) { updates.push(`${f} = ?`); params.push(req.body[f]); }
  }
  if (!updates.length) return res.status(400).json({ error: 'no fields to update' });
  params.push(req.params.id);
  db.prepare(`UPDATE customers SET ${updates.join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...params);
  res.json(db.prepare(`SELECT * FROM customers WHERE id = ?`).get(req.params.id));
});

// The 360 view: everything tied to this one person across brands and channels.
router.get('/:id', (req, res) => {
  const customer = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(req.params.id);
  if (!customer) return res.status(404).json({ error: 'not found' });

  const orders = db.prepare(`SELECT * FROM orders WHERE customer_id = ? OR customer_phone = ? ORDER BY synced_at DESC`)
    .all(customer.id, customer.phone);
  const calls = db.prepare(`
      SELECT calls.*, agents.name AS agent_name FROM calls
      LEFT JOIN agents ON agents.id = calls.agent_id
      WHERE calls.customer_id = ? OR calls.phone_number = ?
      ORDER BY calls.started_at DESC`)
    .all(customer.id, customer.phone);
  const tickets = db.prepare(`
      SELECT tickets.*, agents.name AS agent_name FROM tickets
      LEFT JOIN agents ON agents.id = tickets.agent_id
      WHERE tickets.customer_id = ? OR tickets.customer_phone = ?
      ORDER BY tickets.created_at DESC`)
    .all(customer.id, customer.phone);
  const conversations = db.prepare(`SELECT * FROM conversations WHERE customer_id = ? ORDER BY last_message_at DESC`)
    .all(customer.id);
  const ivrEvents = db.prepare(`SELECT * FROM ivr_events WHERE phone_number = ? ORDER BY created_at DESC LIMIT 20`)
    .all(customer.phone);

  res.json({ ...customer, orders, calls, tickets, conversations, ivrEvents });
});

module.exports = router;
