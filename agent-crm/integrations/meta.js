// Meta integration (Facebook Messenger + Instagram DM + WhatsApp)
// ---------------------------------------------------------------
// Facebook, Instagram and WhatsApp messaging all run through Meta's one
// Graph API / webhook system, so one adapter covers all three. To go live:
//
// 1. Create a Meta App at developers.facebook.com, add the Messenger,
//    Instagram, and WhatsApp products.
// 2. Set a webhook callback URL to https://your-server/api/messages/webhook/meta
//    and a verify token — put that same token in META_VERIFY_TOKEN below.
// 3. Subscribe the webhook to: messages (Messenger), messages (Instagram),
//    messages (WhatsApp Business Account).
// 4. Generate a Page Access Token (Messenger + Instagram share this once
//    your Instagram is linked to the Page) and a WhatsApp access token +
//    phone_number_id, and put them in .env.
//
// Set in .env:
//   META_VERIFY_TOKEN=pick_any_string_and_reuse_it_in_the_meta_dashboard
//   META_PAGE_ACCESS_TOKEN=...      (Messenger + Instagram)
//   WHATSAPP_ACCESS_TOKEN=...
//   WHATSAPP_PHONE_NUMBER_ID=...
// ---------------------------------------------------------------

const fetch = require('node-fetch');

const GRAPH_BASE = 'https://graph.facebook.com/v19.0';
const VERIFY_TOKEN = process.env.META_VERIFY_TOKEN || '';
const PAGE_TOKEN = process.env.META_PAGE_ACCESS_TOKEN || '';
const WHATSAPP_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN || '';
const WHATSAPP_PHONE_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || '';

function verifyWebhook(query) {
  return query['hub.mode'] === 'subscribe' && query['hub.verify_token'] === VERIFY_TOKEN && Boolean(VERIFY_TOKEN);
}

// Normalizes Messenger / Instagram / WhatsApp webhook bodies into one shape:
// { channel, channel_thread_id, sender_name, phone, body, attachment_url, external_message_id }
// Returns [] for non-message events (delivery receipts, read receipts, etc.)
function parseIncomingEvents(body) {
  const events = [];
  if (!body || !body.entry) return events;

  for (const entry of body.entry) {
    // --- Messenger (object: "page") and Instagram (object: "instagram") ---
    if (Array.isArray(entry.messaging)) {
      for (const m of entry.messaging) {
        if (!m.message || m.message.is_echo) continue; // skip our own outbound echoes
        events.push({
          channel: body.object === 'instagram' ? 'instagram' : 'facebook',
          channel_thread_id: m.sender?.id,
          sender_name: null, // TODO: optionally call GET /{sender_id}?fields=name with PAGE_TOKEN to resolve
          phone: null,
          body: m.message.text || null,
          attachment_url: m.message.attachments?.[0]?.payload?.url || null,
          external_message_id: m.message.mid,
        });
      }
    }
    // --- WhatsApp Business Account ---
    if (Array.isArray(entry.changes)) {
      for (const change of entry.changes) {
        const value = change.value || {};
        const contact = value.contacts?.[0];
        for (const msg of value.messages || []) {
          events.push({
            channel: 'whatsapp',
            channel_thread_id: msg.from,
            sender_name: contact?.profile?.name || null,
            phone: msg.from,
            body: msg.text?.body || null,
            attachment_url: msg.image?.id || msg.document?.id || null, // media needs a follow-up media-fetch call
            external_message_id: msg.id,
          });
        }
      }
    }
  }
  return events;
}

async function sendMessage(channel, channelThreadId, text) {
  if (channel === 'facebook' || channel === 'instagram') {
    if (!PAGE_TOKEN) throw new Error('META_PAGE_ACCESS_TOKEN not set');
    const res = await fetch(`${GRAPH_BASE}/me/messages?access_token=${PAGE_TOKEN}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient: { id: channelThreadId }, message: { text } }),
    });
    if (!res.ok) throw new Error(`Meta send failed: ${await res.text()}`);
    return res.json();
  }
  if (channel === 'whatsapp') {
    if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_ID) throw new Error('WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID not set');
    const res = await fetch(`${GRAPH_BASE}/${WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${WHATSAPP_TOKEN}` },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: channelThreadId, type: 'text', text: { body: text } }),
    });
    if (!res.ok) throw new Error(`WhatsApp send failed: ${await res.text()}`);
    return res.json();
  }
  throw new Error(`unknown channel: ${channel}`);
}

module.exports = { verifyWebhook, parseIncomingEvents, sendMessage };
