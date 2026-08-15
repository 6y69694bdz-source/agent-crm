const express = require('express');
const db = require('../db/db');
const nuport = require('../integrations/nuport');
const { findOrCreateCustomer } = require('../db/customers-helper');

const router = express.Router();

router.get('/', (req, res) => {
  const { phone, brand, q } = req.query;
  let sql = `SELECT * FROM orders WHERE 1=1`;
  const params = [];
  if (phone) { sql += ` AND customer_phone = ?`; params.push(phone); }
  if (brand) { sql += ` AND brand = ?`; params.push(brand); }
  if (q) { sql += ` AND (order_number LIKE ? OR customer_name LIKE ?)`; params.push(`%${q}%`, `%${q}%`); }
  sql += ` ORDER BY synced_at DESC LIMIT 200`;
  res.json(db.prepare(sql).all(...params));
});

// TODO: adjust this mapping once you confirm the real Nuport response
// field names from your docs \u2014 this is a best-guess shape.
function mapNuportOrder(raw) {
  return {
    nuport_order_id: String(raw.id ?? raw.order_id ?? ''),
    order_number: raw.order_number ?? raw.reference ?? '',
    customer_name: raw.customer_name ?? raw.customer?.name ?? '',
    customer_phone: raw.customer_phone ?? raw.customer?.phone ?? '',
    status: raw.status ?? '',
    total_amount: Number(raw.total_amount ?? raw.total ?? 0),
    courier: raw.courier ?? raw.courier_name ?? '',
    brand: raw.brand ?? raw.store_name ?? '',
  };
}

// Pulls latest orders from Nuport and upserts them into the local cache,
// so the CRM stays fast and works even if Nuport is briefly unreachable.
router.post('/sync', async (req, res) => {
  if (!nuport.isConfigured()) {
    return res.status(400).json({
      error: 'Nuport not configured. Set NUPORT_API_BASE and NUPORT_API_KEY in .env',
    });
  }
  try {
    const raw = await nuport.fetchOrders({ since: req.body?.since });
    const list = Array.isArray(raw) ? raw : raw.data || raw.orders || [];
    const upsert = db.prepare(`
      INSERT INTO orders (nuport_order_id, order_number, customer_name, customer_phone, status, total_amount, courier, brand, customer_id, synced_at)
      VALUES (@nuport_order_id, @order_number, @customer_name, @customer_phone, @status, @total_amount, @courier, @brand, @customer_id, datetime('now'))
      ON CONFLICT(nuport_order_id) DO UPDATE SET
        order_number=excluded.order_number, customer_name=excluded.customer_name,
        customer_phone=excluded.customer_phone, status=excluded.status,
        total_amount=excluded.total_amount, courier=excluded.courier,
        brand=excluded.brand, customer_id=excluded.customer_id, synced_at=excluded.synced_at
    `);
    const tx = db.transaction((rows) => rows.forEach((r) => {
      const mapped = mapNuportOrder(r);
      mapped.customer_id = findOrCreateCustomer(mapped.customer_phone, mapped.customer_name);
      upsert.run(mapped);
    }));
    tx(list);
    res.json({ ok: true, synced: list.length });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

module.exports = router;
