const express = require('express');
const db = require('../db/db');
const { normalizePhone } = require('../db/customers-helper');

const router = express.Router();

// Point your PBX/IVR builder at this URL from each menu node, e.g. after
// the caller presses a digit: POST /api/ivr/event
// { "phone_number": "01711000111", "digits_pressed": "2", "menu_node": "main_menu" }
// This just logs the path taken so agents have context — it does not run
// the IVR menu itself (that logic lives in your PBX/provider's IVR builder
// or dialplan).
router.post('/event', (req, res) => {
  const { phone_number, digits_pressed, menu_node, external_call_id } = req.body;
  if (!phone_number || !menu_node) {
    return res.status(400).json({ error: 'phone_number and menu_node are required' });
  }
  const info = db
    .prepare(`INSERT INTO ivr_events (phone_number, digits_pressed, menu_node, external_call_id) VALUES (?,?,?,?)`)
    .run(normalizePhone(phone_number), digits_pressed || null, menu_node, external_call_id || null);
  res.status(201).json(db.prepare(`SELECT * FROM ivr_events WHERE id = ?`).get(info.lastInsertRowid));
});

router.get('/events', (req, res) => {
  const { phone } = req.query;
  if (!phone) return res.status(400).json({ error: 'phone query param required' });
  res.json(
    db.prepare(`SELECT * FROM ivr_events WHERE phone_number = ? ORDER BY created_at DESC LIMIT 50`)
      .all(normalizePhone(phone))
  );
});

module.exports = router;
