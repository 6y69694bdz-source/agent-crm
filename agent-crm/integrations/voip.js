// VoIP / SIP trunk integration
// ---------------------------------------------------------------
// MicroSIP itself has no API \u2014 it's just the softphone app on each agent's
// PC. Call records/recordings actually live with your local BD VoIP/SIP
// trunk provider. Most such providers can POST a webhook (or you can poll
// their CDR API) whenever a call ends.
//
// This file normalizes whatever payload your provider sends into the
// shape calls.js expects. Ask your provider for their webhook payload
// format (or CDR export format) and adjust FIELD_MAP below \u2014 you
// shouldn't need to touch anything else.
// ---------------------------------------------------------------

// Map your provider's field names (left, edit these) to our field names (right, keep these)
const FIELD_MAP = {
  agent_extension: 'extension',      // e.g. provider sends "ext" or "agent_id"
  phone_number: 'caller_id',         // e.g. provider sends "from" / "src"
  direction: 'call_type',            // e.g. provider sends "direction"
  duration_seconds: 'billsec',       // e.g. provider sends "duration" or "billsec"
  status: 'disposition',             // e.g. provider sends "status"
  recording_url: 'recording',        // e.g. provider sends "recording_url"
  external_cdr_id: 'uniqueid',       // e.g. provider sends "call_id" or "uniqueid"
  started_at: 'start_time',
};

function normalizeStatus(raw) {
  const s = String(raw || '').toLowerCase();
  if (s.includes('answer') || s.includes('complet')) return 'completed';
  if (s.includes('no answer') || s.includes('miss')) return 'missed';
  if (s.includes('voicemail')) return 'voicemail';
  if (s.includes('fail') || s.includes('busy')) return 'failed';
  return 'completed';
}

function normalizeDirection(raw) {
  const s = String(raw || '').toLowerCase();
  return s.startsWith('out') ? 'outbound' : 'inbound';
}

// Turns a raw webhook body from your provider into the shape our /api/calls
// insert expects: { extension, phone_number, direction, duration_seconds, status, recording_url, external_cdr_id, started_at }
function normalizeCdrPayload(raw) {
  const get = (key) => raw[FIELD_MAP[key]] ?? raw[key];
  return {
    extension: get('agent_extension'),
    phone_number: get('phone_number'),
    direction: normalizeDirection(get('direction')),
    duration_seconds: Number(get('duration_seconds')) || 0,
    status: normalizeStatus(get('status')),
    recording_url: get('recording_url') || null,
    external_cdr_id: String(get('external_cdr_id') || ''),
    started_at: get('started_at') || new Date().toISOString(),
  };
}

module.exports = { normalizeCdrPayload };

// ---------------------------------------------------------------
// Click-to-call (CTI): lets an agent click a phone number inside the CRM
// and have their desk phone/softphone dial it automatically — a standard
// feature of BD call-center CRMs (iHelpBD, etc). How this actually works
// depends entirely on your VoIP/SIP trunk provider:
//   - Some providers expose an HTTP "originate call" API you call with
//     (extension, destination number).
//   - Some support a SIP REFER / click-to-dial URL scheme.
//   - MicroSIP itself supports being driven via a "sip:" URI or its
//     command-line/registry interface, but that has to be triggered from
//     the agent's own PC, not from a remote server — so this typically
//     needs a small local helper/browser extension on each agent's
//     machine that listens for a signal from the CRM and tells MicroSIP
//     to dial. Ask your VoIP provider what click-to-dial options they offer.
// ---------------------------------------------------------------
async function clickToDial(/* extension, destinationNumber */) {
  throw new Error(
    'Click-to-dial not wired up yet — ask your VoIP provider for their originate-call API, then implement it here.'
  );
}
module.exports.clickToDial = clickToDial;
