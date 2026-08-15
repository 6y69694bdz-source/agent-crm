const db = require('./db');

// Normalizes a Bangladeshi-style phone number so the same customer isn't
// created twice for "01711000111" vs "+8801711000111" vs "8801711000111".
function normalizePhone(raw) {
  if (!raw) return null;
  let p = String(raw).replace(/[^\d+]/g, '');
  if (p.startsWith('+880')) p = '0' + p.slice(4);
  else if (p.startsWith('880')) p = '0' + p.slice(3);
  return p || null;
}

// Every call, order, ticket, or message that carries a phone number
// resolves to (or creates) one customer record here, so all of it shows
// up under one profile regardless of which channel it came in on.
function findOrCreateCustomer(phone, name) {
  const normalized = normalizePhone(phone);
  if (!normalized) return null;

  const existing = db.prepare(`SELECT * FROM customers WHERE phone = ?`).get(normalized);
  if (existing) {
    if (name && !existing.name) {
      db.prepare(`UPDATE customers SET name = ?, updated_at = datetime('now') WHERE id = ?`).run(name, existing.id);
    }
    return existing.id;
  }

  const info = db
    .prepare(`INSERT INTO customers (phone, name) VALUES (?, ?)`)
    .run(normalized, name || null);
  return info.lastInsertRowid;
}

module.exports = { normalizePhone, findOrCreateCustomer };
