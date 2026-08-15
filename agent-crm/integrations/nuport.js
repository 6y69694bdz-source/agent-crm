// Nuport integration
// ---------------------------------------------------------------
// Nuport doesn't have a single public API spec online \u2014 you already have
// an API key + docs from Nuport for your account, so fill in the exact
// endpoint paths / response field names below from those docs. Everything
// else in the app (agents, calls, tickets, dashboard) works without this.
//
// Set in .env:
//   NUPORT_API_BASE=https://api.nuport.io   (replace with the base URL from your docs)
//   NUPORT_API_KEY=your_key_here
// ---------------------------------------------------------------

const fetch = require('node-fetch');

const BASE_URL = process.env.NUPORT_API_BASE || '';
const API_KEY = process.env.NUPORT_API_KEY || '';

function isConfigured() {
  return Boolean(BASE_URL && API_KEY);
}

async function nuportRequest(pathname, options = {}) {
  if (!isConfigured()) {
    throw new Error('Nuport not configured \u2014 set NUPORT_API_BASE and NUPORT_API_KEY in .env');
  }
  const res = await fetch(`${BASE_URL}${pathname}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      // TODO: confirm the auth header format in your Nuport docs.
      // Common patterns: 'Authorization: Bearer <key>' or a custom 'X-API-KEY' header.
      Authorization: `Bearer ${API_KEY}`,
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Nuport API error ${res.status}: ${body}`);
  }
  return res.json();
}

// TODO: point this at the real "list orders" endpoint from your docs,
// and adjust the field mapping in routes/orders.js -> mapNuportOrder()
// to match the actual response shape.
async function fetchOrders({ since } = {}) {
  const qs = since ? `?since=${encodeURIComponent(since)}` : '';
  return nuportRequest(`/v1/orders${qs}`);
}

async function fetchOrderByPhone(phone) {
  return nuportRequest(`/v1/orders?customer_phone=${encodeURIComponent(phone)}`);
}

module.exports = { isConfigured, fetchOrders, fetchOrderByPhone };
