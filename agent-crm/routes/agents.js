const express = require('express');
const db = require('../db/db');

const router = express.Router();

router.get('/', (req, res) => {
  const { skill } = req.query;
  let sql = `SELECT * FROM agents WHERE 1=1`;
  const params = [];
  if (skill) { sql += ` AND (',' || skills || ',') LIKE ?`; params.push(`%,${skill},%`); }
  sql += ` ORDER BY name`;
  res.json(db.prepare(sql).all(...params));
});

router.post('/', (req, res) => {
  const { name, email, phone_extension, role } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  const info = db
    .prepare(`INSERT INTO agents (name, email, phone_extension, role) VALUES (?,?,?,?)`)
    .run(name, email || null, phone_extension || null, role || 'agent');
  res.status(201).json(db.prepare(`SELECT * FROM agents WHERE id = ?`).get(info.lastInsertRowid));
});

// Edit an agent's profile fields — name, role, extension, and skills (which
// queues they belong to: inbound, outbound, messaging — comma-separated).
// Live status changes go through PATCH /:id/status instead, since those
// need the status_log bookkeeping.
router.patch('/:id', (req, res) => {
  const agent = db.prepare(`SELECT * FROM agents WHERE id = ?`).get(req.params.id);
  if (!agent) return res.status(404).json({ error: 'agent not found' });
  const fields = ['name', 'email', 'phone_extension', 'role', 'skills'];
  const updates = [];
  const params = [];
  for (const f of fields) {
    if (req.body[f] !== undefined) { updates.push(`${f} = ?`); params.push(req.body[f]); }
  }
  if (!updates.length) return res.status(400).json({ error: 'no fields to update' });
  params.push(req.params.id);
  db.prepare(`UPDATE agents SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  res.json(db.prepare(`SELECT * FROM agents WHERE id = ?`).get(req.params.id));
});

// Change an agent's live status (online / on_call / break / offline).
// Closes out the previous open status_log row and opens a new one, so
// break duration / online duration can be reported on later.
router.patch('/:id/status', (req, res) => {
  const { status, reason } = req.body;
  const validStatuses = ['online', 'on_call', 'break', 'offline'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: `status must be one of ${validStatuses.join(', ')}` });
  }
  const agent = db.prepare(`SELECT * FROM agents WHERE id = ?`).get(req.params.id);
  if (!agent) return res.status(404).json({ error: 'agent not found' });

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE agent_status_log SET ended_at = datetime('now') WHERE agent_id = ? AND ended_at IS NULL`
    ).run(agent.id);
    db.prepare(`INSERT INTO agent_status_log (agent_id, status, reason) VALUES (?,?,?)`).run(
      agent.id, status, reason || null
    );
    db.prepare(`UPDATE agents SET status = ? WHERE id = ?`).run(status, agent.id);
  });
  tx();

  res.json(db.prepare(`SELECT * FROM agents WHERE id = ?`).get(agent.id));
});

// Status history for one agent \u2014 powers a "time in break today" style report
router.get('/:id/status-log', (req, res) => {
  const rows = db
    .prepare(`SELECT * FROM agent_status_log WHERE agent_id = ? ORDER BY started_at DESC LIMIT 200`)
    .all(req.params.id);
  res.json(rows);
});

// Today's break time (in seconds) per agent \u2014 for the dashboard
router.get('/reports/break-time-today', (req, res) => {
  const rows = db
    .prepare(
      `SELECT agent_id,
              SUM(
                (julianday(COALESCE(ended_at, datetime('now'))) - julianday(started_at)) * 86400
              ) AS break_seconds
       FROM agent_status_log
       WHERE status = 'break' AND date(started_at) = date('now')
       GROUP BY agent_id`
    )
    .all();
  res.json(rows);
});

// Quick per-agent performance snapshot for today — calls handled, average
// handle time, tickets resolved. Useful on the Agents tab without needing
// a separate reporting tool.
router.get('/reports/performance-today', (req, res) => {
  const rows = db.prepare(`
    SELECT
      agents.id AS agent_id,
      agents.name,
      COUNT(DISTINCT calls.id) AS calls_handled,
      COALESCE(AVG(calls.duration_seconds), 0) AS avg_duration_seconds,
      (SELECT COUNT(*) FROM tickets WHERE tickets.agent_id = agents.id AND tickets.status = 'resolved' AND date(tickets.updated_at) = date('now')) AS tickets_resolved
    FROM agents
    LEFT JOIN calls ON calls.agent_id = agents.id AND date(calls.started_at) = date('now')
    GROUP BY agents.id
    ORDER BY agents.name
  `).all();
  res.json(rows);
});

module.exports = router;
