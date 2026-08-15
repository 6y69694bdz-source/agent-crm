// TikTok integration
// ---------------------------------------------------------------
// Honest heads-up: TikTok's DM / business messaging API is not open
// self-serve like Meta's — access is invite-only and mostly granted to
// larger advertisers/BPOs via TikTok Shop or TikTok for Business
// partnerships. You may need to apply through your TikTok Business/Shop
// account manager before any of this can go live. This file is built in
// the same shape as integrations/meta.js so it's a drop-in once you have
// credentials — but treat this as scaffolding, not a working connection.
//
// Set in .env once you have access:
//   TIKTOK_ACCESS_TOKEN=...
//   TIKTOK_APP_SECRET=...        (for webhook signature verification)
// ---------------------------------------------------------------

function verifyWebhookSignature(req) {
  // TODO: TikTok signs webhook payloads with a secret header — implement
  // once you have the exact header name + signing scheme from their docs.
  return Boolean(process.env.TIKTOK_APP_SECRET);
}

// TODO: fill in once TikTok's message payload shape is confirmed from your
// approved app's docs — this is a placeholder shape.
function parseIncomingEvents(body) {
  if (!body || !Array.isArray(body.messages)) return [];
  return body.messages.map((m) => ({
    channel: 'tiktok',
    channel_thread_id: m.conversation_id,
    sender_name: m.sender?.display_name || null,
    phone: null,
    body: m.text || null,
    attachment_url: m.attachment_url || null,
    external_message_id: m.message_id,
  }));
}

async function sendMessage() {
  throw new Error('TikTok messaging is not connected yet — requires approved TikTok Business API access.');
}

module.exports = { verifyWebhookSignature, parseIncomingEvents, sendMessage };
