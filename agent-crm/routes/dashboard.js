const express = require('express');
const db = require('../db/db');

const router = express.Router();

router.get('/summary', (req, res) => {
  const agentsByStatus = db
    .prepare(`SELECT status, COUNT(*) AS n FROM agents GROUP BY status`)
    .all();
  const callsToday = db
    .prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(duration_seconds),0) AS total_seconds
               FROM calls WHERE date(started_at) = date('now')`)
    .get();
  const missedToday = db
    .prepare(`SELECT COUNT(*) AS n FROM calls WHERE status='missed' AND date(started_at) = date('now')`)
    .get();
  const ticketsByStatus = db
    .prepare(`SELECT status, COUNT(*) AS n FROM tickets GROUP BY status`)
    .all();
  const urgentOpenTickets = db
    .prepare(`SELECT COUNT(*) AS n FROM tickets WHERE priority='urgent' AND status IN ('open','in_progress')`)
    .get();

  res.json({ agentsByStatus, callsToday, missedToday, ticketsByStatus, urgentOpenTickets });
});

// Call volume by hour for today — powers the Reports view's bar chart.
router.get('/calls-by-hour', (req, res) => {
  const rows = db.prepare(`
    SELECT strftime('%H', started_at) AS hour,
           COUNT(*) AS total,
           SUM(CASE WHEN status='missed' THEN 1 ELSE 0 END) AS missed,
           SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed
    FROM calls
    WHERE date(started_at) = date('now')
    GROUP BY hour ORDER BY hour
  `).all();
  // fill in every hour 00-23 so the chart doesn't have gaps
  const byHour = Object.fromEntries(rows.map((r) => [r.hour, r]));
  const full = [];
  for (let h = 0; h < 24; h++) {
    const key = String(h).padStart(2, '0');
    full.push(byHour[key] || { hour: key, total: 0, missed: 0, completed: 0 });
  }
  res.json(full);
});

// Missed calls today that haven't been called back yet — quick callback list.
router.get('/missed-calls', (req, res) => {
  const rows = db.prepare(`
    SELECT calls.*, customers.name AS customer_name
    FROM calls LEFT JOIN customers ON customers.id = calls.customer_id
    WHERE calls.status = 'missed' AND date(calls.started_at) = date('now')
    ORDER BY calls.started_at DESC
  `).all();
  res.json(rows);
});

module.exports = router;
