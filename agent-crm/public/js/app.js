const API = '/api';
const contentEl = document.getElementById('content');
const titleEl = document.getElementById('view-title');
const modal = document.getElementById('modal');
const backdrop = document.getElementById('modal-backdrop');

let AGENTS = [];

// ---------- helpers ----------
async function api(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.json();
}

function fmtDuration(sec) {
  sec = Number(sec) || 0;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function statusBadge(status) {
  const map = {
    online: 'calm', on_call: 'info', break: 'warn', offline: 'offline',
    open: 'signal', in_progress: 'info', resolved: 'calm', closed: 'offline',
    urgent: 'signal', high: 'warn', normal: 'info', low: 'offline',
    completed: 'calm', missed: 'signal', voicemail: 'warn', failed: 'signal',
    pending: 'warn', in_transit: 'info', delivered: 'calm', returned: 'signal',
  };
  const cls = map[status] || 'offline';
  return `<span class="badge badge-${cls}">${status.replace('_', ' ')}</span>`;
}

function pulseFor(status) {
  const map = { online: 'online', on_call: 'oncall', break: 'break', offline: 'offline' };
  return `<span class="pulse pulse-${map[status] || 'offline'}"></span>`;
}

function closeModal() {
  modal.classList.remove('open');
  backdrop.classList.remove('open');
  modal.innerHTML = '';
}
backdrop.addEventListener('click', closeModal);

function openModal(html) {
  modal.innerHTML = html;
  modal.classList.add('open');
  backdrop.classList.add('open');
}

// ---------- clock ----------
function tickClock() {
  document.getElementById('clock').textContent = new Date().toLocaleString('en-GB', {
    weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
}
setInterval(tickClock, 1000); tickClock();

// ---------- nav ----------
document.getElementById('nav').addEventListener('click', (e) => {
  const btn = e.target.closest('.nav-item');
  if (!btn) return;
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  render(btn.dataset.view);
});

async function render(view) {
  titleEl.textContent = { overview: 'Overview', agents: 'Agents', calls: 'Calls', messages: 'Messages', tickets: 'Tickets', customers: 'Customers', orders: 'Orders', reports: 'Reports' }[view];
  contentEl.innerHTML = '<div class="empty">Loading…</div>';
  try {
    if (view === 'overview') return renderOverview();
    if (view === 'agents') return renderAgents();
    if (view === 'calls') return renderCalls();
    if (view === 'messages') return renderMessages();
    if (view === 'tickets') return renderTickets();
    if (view === 'customers') return renderCustomers();
    if (view === 'orders') return renderOrders();
    if (view === 'reports') return renderReports();
  } catch (err) {
    contentEl.innerHTML = `<div class="empty">Couldn't load this view — ${err.message}</div>`;
  }
}

// ---------- overview ----------
async function renderOverview() {
  const [summary, agents] = await Promise.all([api('/dashboard/summary'), api('/agents')]);
  AGENTS = agents;
  const byStatus = Object.fromEntries(summary.agentsByStatus.map((r) => [r.status, r.n]));
  const ticketsByStatus = Object.fromEntries(summary.ticketsByStatus.map((r) => [r.status, r.n]));

  contentEl.innerHTML = `
    <div class="grid grid-4">
      <div class="card">
        <p class="card-label">Agents online</p>
        <p class="card-value">${(byStatus.online || 0) + (byStatus.on_call || 0)}</p>
        <p class="card-sub">${byStatus.on_call || 0} on a call · ${byStatus.break || 0} on break</p>
      </div>
      <div class="card">
        <p class="card-label">Calls today</p>
        <p class="card-value">${summary.callsToday.n}</p>
        <p class="card-sub">${fmtDuration(summary.callsToday.total_seconds)} total talk time</p>
      </div>
      <div class="card">
        <p class="card-label">Missed today</p>
        <p class="card-value">${summary.missedToday.n}</p>
        <p class="card-sub">needs callback</p>
      </div>
      <div class="card">
        <p class="card-label">Open tickets</p>
        <p class="card-value">${(ticketsByStatus.open || 0) + (ticketsByStatus.in_progress || 0)}</p>
        <p class="card-sub">${summary.urgentOpenTickets.n} urgent</p>
      </div>
    </div>

    <p class="section-title">Agents right now</p>
    <table>
      <thead><tr><th>Agent</th><th>Status</th><th>Extension</th></tr></thead>
      <tbody>
        ${agents.map((a) => `
          <tr>
            <td>${a.name}</td>
            <td>${pulseFor(a.status)} ${statusBadge(a.status)}</td>
            <td class="mono">${a.phone_extension || '—'}</td>
          </tr>`).join('') || `<tr><td colspan="3" class="empty">No agents yet</td></tr>`}
      </tbody>
    </table>
  `;
}

// ---------- agents ----------
async function renderAgents() {
  const agents = await api('/agents');
  AGENTS = agents;
  contentEl.innerHTML = `
    <div class="toolbar">
      <div></div>
      <button class="btn" id="add-agent-btn">+ Add agent</button>
    </div>
    <table>
      <thead><tr><th>Agent</th><th>Status</th><th>Extension</th><th>Role</th><th>Skills / queues</th><th>Live status</th></tr></thead>
      <tbody>
        ${agents.map((a) => `
          <tr>
            <td>${a.name}<div class="mono" style="font-size:11px">${a.email || ''}</div></td>
            <td>${pulseFor(a.status)} ${statusBadge(a.status)}</td>
            <td class="mono">${a.phone_extension || '—'}</td>
            <td>${a.role}</td>
            <td>
              <div class="skills-editor" data-id="${a.id}">
                ${['inbound', 'outbound', 'messaging'].map((s) => `
                  <label><input type="checkbox" class="skill-check" value="${s}" ${(a.skills || '').split(',').includes(s) ? 'checked' : ''}>${s}</label>
                `).join('')}
              </div>
            </td>
            <td>
              <select class="status-select" data-id="${a.id}">
                ${['online', 'on_call', 'break', 'offline'].map((s) => `<option value="${s}" ${s === a.status ? 'selected' : ''}>${s.replace('_', ' ')}</option>`).join('')}
              </select>
            </td>
          </tr>`).join('') || `<tr><td colspan="6" class="empty">No agents yet</td></tr>`}
      </tbody>
    </table>
  `;
  document.getElementById('add-agent-btn').addEventListener('click', showAddAgentModal);
  document.querySelectorAll('.status-select').forEach((sel) => {
    sel.addEventListener('change', async (e) => {
      await api(`/agents/${e.target.dataset.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
      renderAgents();
    });
  });
  document.querySelectorAll('.skills-editor').forEach((box) => {
    box.addEventListener('change', async () => {
      const checked = [...box.querySelectorAll('.skill-check:checked')].map((c) => c.value);
      await api(`/agents/${box.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ skills: checked.join(',') }) });
    });
  });
}

function showAddAgentModal() {
  openModal(`
    <h2>Add agent</h2>
    <div class="field"><label>Name</label><input type="text" id="f-name" style="width:100%"></div>
    <div class="field"><label>Email</label><input type="text" id="f-email" style="width:100%"></div>
    <div class="field"><label>Extension</label><input type="text" id="f-ext" style="width:100%"></div>
    <div class="field">
      <label>Role</label>
      <select id="f-role" style="width:100%">
        <option value="agent">agent</option>
        <option value="supervisor">supervisor</option>
        <option value="admin">admin</option>
      </select>
    </div>
    <div class="modal-actions">
      <button class="btn btn-ghost" id="cancel">Cancel</button>
      <button class="btn" id="save">Add agent</button>
    </div>
  `);
  document.getElementById('cancel').addEventListener('click', closeModal);
  document.getElementById('save').addEventListener('click', async () => {
    const name = document.getElementById('f-name').value.trim();
    if (!name) return;
    await api('/agents', {
      method: 'POST',
      body: JSON.stringify({
        name,
        email: document.getElementById('f-email').value.trim(),
        phone_extension: document.getElementById('f-ext').value.trim(),
        role: document.getElementById('f-role').value,
      }),
    });
    closeModal();
    renderAgents();
  });
}

// ---------- calls ----------
async function renderCalls() {
  const [calls, agents] = await Promise.all([api('/calls'), api('/agents')]);
  AGENTS = agents;
  contentEl.innerHTML = `
    <table>
      <thead><tr><th>When</th><th>Agent</th><th>Customer</th><th>Direction</th><th>Number</th><th>Duration</th><th>Status</th><th>IVR path</th><th>Recording</th></tr></thead>
      <tbody>
        ${calls.map((c) => `
          <tr>
            <td class="mono">${fmtTime(c.started_at)}</td>
            <td>${c.agent_name || '<span class="mono">unassigned</span>'}</td>
            <td>${c.customer_name || '<span class="mono">unknown</span>'}</td>
            <td>${c.direction}</td>
            <td class="mono">${c.phone_number || '—'}</td>
            <td class="mono">${fmtDuration(c.duration_seconds)}</td>
            <td>${statusBadge(c.status)}</td>
            <td class="mono" style="font-size:11px">${c.ivr_path || '—'}</td>
            <td>${c.recording_url ? `<a href="${c.recording_url}" target="_blank">play</a>` : '—'}</td>
          </tr>`).join('') || `<tr><td colspan="9" class="empty">No calls logged yet</td></tr>`}
      </tbody>
    </table>
  `;
}

// ---------- tickets ----------
async function renderTickets() {
  const [tickets, agents] = await Promise.all([api('/tickets'), api('/agents')]);
  AGENTS = agents;
  contentEl.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-filters">
        <select id="filter-status">
          <option value="">All statuses</option>
          ${['open', 'in_progress', 'resolved', 'closed'].map((s) => `<option value="${s}">${s.replace('_', ' ')}</option>`).join('')}
        </select>
      </div>
      <button class="btn" id="add-ticket-btn">+ New ticket</button>
    </div>
    <table>
      <thead><tr><th>Subject</th><th>Priority</th><th>Status</th><th>Assignee</th><th>Order</th><th></th></tr></thead>
      <tbody id="tickets-body">
        ${ticketRows(tickets)}
      </tbody>
    </table>
  `;
  document.getElementById('add-ticket-btn').addEventListener('click', () => showTicketModal());
  document.getElementById('filter-status').addEventListener('change', async (e) => {
    const list = await api(`/tickets${e.target.value ? `?status=${e.target.value}` : ''}`);
    document.getElementById('tickets-body').innerHTML = ticketRows(list);
    bindTicketRowClicks();
  });
  bindTicketRowClicks();
}

function ticketRows(tickets) {
  return tickets.map((t) => `
    <tr class="ticket-row" data-id="${t.id}" style="cursor:pointer">
      <td>${t.subject}</td>
      <td>${statusBadge(t.priority)}</td>
      <td>${statusBadge(t.status)}</td>
      <td>${t.agent_name || '<span class="mono">unassigned</span>'}</td>
      <td>${t.order_number ? `<span class="mono">${t.order_number}</span> <span class="brand-tag">${t.brand || ''}</span>` : '—'}</td>
      <td class="mono" style="font-size:11px">${fmtTime(t.created_at)}</td>
    </tr>`).join('') || `<tr><td colspan="6" class="empty">No tickets yet</td></tr>`;
}

function bindTicketRowClicks() {
  document.querySelectorAll('.ticket-row').forEach((row) => {
    row.addEventListener('click', () => showTicketModal(row.dataset.id));
  });
}

async function showTicketModal(id) {
  const isEdit = Boolean(id);
  const ticket = isEdit ? await api(`/tickets/${id}`) : null;

  openModal(`
    <h2>${isEdit ? 'Ticket #' + id : 'New ticket'}</h2>
    <div class="field"><label>Subject</label><input type="text" id="f-subject" style="width:100%" value="${ticket ? escapeHtml(ticket.subject) : ''}"></div>
    <div class="field"><label>Description</label><textarea id="f-desc" style="width:100%">${ticket ? escapeHtml(ticket.description || '') : ''}</textarea></div>
    <div class="field"><label>Customer phone</label><input type="text" id="f-phone" style="width:100%" value="${ticket ? escapeHtml(ticket.customer_phone || '') : ''}"></div>
    <div style="display:flex; gap:10px;">
      <div class="field" style="flex:1"><label>Priority</label>
        <select id="f-priority" style="width:100%">
          ${['low', 'normal', 'high', 'urgent'].map((p) => `<option value="${p}" ${ticket && ticket.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
      </div>
      ${isEdit ? `
      <div class="field" style="flex:1"><label>Status</label>
        <select id="f-status" style="width:100%">
          ${['open', 'in_progress', 'resolved', 'closed'].map((s) => `<option value="${s}" ${ticket.status === s ? 'selected' : ''}>${s.replace('_', ' ')}</option>`).join('')}
        </select>
      </div>` : ''}
      <div class="field" style="flex:1"><label>Assignee</label>
        <select id="f-agent" style="width:100%">
          <option value="">unassigned</option>
          ${AGENTS.map((a) => `<option value="${a.id}" ${ticket && ticket.agent_id === a.id ? 'selected' : ''}>${a.name}</option>`).join('')}
        </select>
      </div>
    </div>
    ${isEdit ? `
      <p class="section-title" style="margin-top:18px">Comments</p>
      <div id="comments">
        ${(ticket.comments || []).map((c) => `
          <div class="ticket-comment">
            <div class="meta">${c.agent_name || 'system'} · ${fmtTime(c.created_at)}</div>
            <div>${escapeHtml(c.comment)}</div>
          </div>`).join('') || '<p class="empty">No comments yet</p>'}
      </div>
      <div class="field" style="margin-top:10px"><textarea id="f-comment" placeholder="Add a comment…" style="width:100%"></textarea></div>
      <button class="btn btn-ghost btn-sm" id="add-comment">Add comment</button>
    ` : ''}
    <div class="modal-actions">
      <button class="btn btn-ghost" id="cancel">Close</button>
      <button class="btn" id="save">${isEdit ? 'Save changes' : 'Create ticket'}</button>
    </div>
  `);

  document.getElementById('cancel').addEventListener('click', closeModal);
  document.getElementById('save').addEventListener('click', async () => {
    const payload = {
      subject: document.getElementById('f-subject').value.trim(),
      description: document.getElementById('f-desc').value.trim(),
      customer_phone: document.getElementById('f-phone').value.trim(),
      priority: document.getElementById('f-priority').value,
      agent_id: document.getElementById('f-agent').value || null,
    };
    if (!payload.subject) return;
    if (isEdit) {
      payload.status = document.getElementById('f-status').value;
      await api(`/tickets/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    } else {
      await api('/tickets', { method: 'POST', body: JSON.stringify(payload) });
    }
    closeModal();
    renderTickets();
  });

  if (isEdit) {
    document.getElementById('add-comment').addEventListener('click', async () => {
      const comment = document.getElementById('f-comment').value.trim();
      if (!comment) return;
      await api(`/tickets/${id}/comments`, { method: 'POST', body: JSON.stringify({ comment }) });
      showTicketModal(id);
    });
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

// ---------- orders ----------
async function renderOrders() {
  const orders = await api('/orders');
  contentEl.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-filters">
        <input type="text" id="search-orders" placeholder="Search order # or customer…">
      </div>
      <button class="btn btn-ghost" id="sync-btn">↻ Sync from Nuport</button>
    </div>
    <table>
      <thead><tr><th>Order</th><th>Brand</th><th>Customer</th><th>Phone</th><th>Status</th><th>Courier</th><th>Amount</th></tr></thead>
      <tbody id="orders-body">
        ${orderRows(orders)}
      </tbody>
    </table>
  `;
  document.getElementById('search-orders').addEventListener('input', async (e) => {
    const list = await api(`/orders?q=${encodeURIComponent(e.target.value)}`);
    document.getElementById('orders-body').innerHTML = orderRows(list);
  });
  document.getElementById('sync-btn').addEventListener('click', async () => {
    try {
      const r = await api('/orders/sync', { method: 'POST', body: JSON.stringify({}) });
      alert(`Synced ${r.synced} orders from Nuport.`);
      renderOrders();
    } catch (err) {
      alert(`Sync failed: ${err.message}\n\nCheck NUPORT_API_BASE / NUPORT_API_KEY in .env and the endpoint path in integrations/nuport.js`);
    }
  });
}

function orderRows(orders) {
  return orders.map((o) => `
    <tr>
      <td class="mono">${o.order_number}</td>
      <td class="brand-tag">${o.brand || '—'}</td>
      <td>${o.customer_name}</td>
      <td class="mono">${o.customer_phone}</td>
      <td>${statusBadge(o.status)}</td>
      <td>${o.courier || '—'}</td>
      <td class="mono">৳${o.total_amount}</td>
    </tr>`).join('') || `<tr><td colspan="7" class="empty">No orders cached yet — hit "Sync from Nuport"</td></tr>`;
}

// ---------- messages (unified inbox) ----------
let activeConvoId = null;

async function renderMessages() {
  const [convos, agents] = await Promise.all([api('/messages/conversations'), api('/agents')]);
  AGENTS = agents;
  contentEl.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-filters">
        <select id="filter-channel">
          <option value="">All channels</option>
          ${['facebook', 'instagram', 'whatsapp', 'tiktok'].map((c) => `<option value="${c}">${c}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="inbox-layout">
      <div class="convo-list" id="convo-list">${convoItems(convos)}</div>
      <div class="thread-pane" id="thread-pane">
        <div class="empty">Select a conversation</div>
      </div>
    </div>
  `;
  document.getElementById('filter-channel').addEventListener('change', async (e) => {
    const list = await api(`/messages/conversations${e.target.value ? `?channel=${e.target.value}` : ''}`);
    document.getElementById('convo-list').innerHTML = convoItems(list);
    bindConvoClicks();
  });
  bindConvoClicks();
}

function convoItems(convos) {
  return convos.map((c) => `
    <div class="convo-item ${c.id === activeConvoId ? 'active' : ''}" data-id="${c.id}">
      <div class="ci-top">
        <span class="ci-name">${c.customer_name || c.customer_phone || 'Unknown'}</span>
        <span class="channel-tag channel-${c.channel}">${c.channel}</span>
      </div>
      <div class="ci-snippet">${c.last_message ? escapeHtml(c.last_message) : 'No messages yet'}</div>
    </div>
  `).join('') || '<div class="empty">No conversations yet</div>';
}

function bindConvoClicks() {
  document.querySelectorAll('.convo-item').forEach((el) => {
    el.addEventListener('click', () => openConversation(el.dataset.id));
  });
}

async function openConversation(id) {
  activeConvoId = Number(id);
  document.querySelectorAll('.convo-item').forEach((el) => el.classList.toggle('active', el.dataset.id == id));
  const convo = await api(`/messages/conversations/${id}`);
  const pane = document.getElementById('thread-pane');
  pane.innerHTML = `
    <div style="padding:14px; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
      <div>
        <strong>${convo.customer_name || convo.customer_phone || 'Unknown'}</strong>
        <span class="channel-tag channel-${convo.channel}" style="margin-left:8px">${convo.channel}</span>
      </div>
      <select id="assign-agent" style="font-size:12px">
        <option value="">Unassigned</option>
        ${AGENTS.map((a) => `<option value="${a.id}" ${convo.assigned_agent_id === a.id ? 'selected' : ''}>${a.name}</option>`).join('')}
      </select>
    </div>
    <div class="thread-messages" id="thread-messages">
      ${convo.messages.map((m) => `<div class="msg-bubble msg-${m.direction}">${escapeHtml(m.body || '[attachment]')}</div>`).join('') || '<div class="empty">No messages yet</div>'}
    </div>
    <div class="thread-reply">
      <textarea id="reply-text" placeholder="Type a reply…"></textarea>
      <button class="btn" id="send-reply">Send</button>
    </div>
  `;
  const msgBox = document.getElementById('thread-messages');
  msgBox.scrollTop = msgBox.scrollHeight;

  document.getElementById('assign-agent').addEventListener('change', async (e) => {
    await api(`/messages/conversations/${id}`, { method: 'PATCH', body: JSON.stringify({ assigned_agent_id: e.target.value || null }) });
  });
  document.getElementById('send-reply').addEventListener('click', async () => {
    const text = document.getElementById('reply-text').value.trim();
    if (!text) return;
    try {
      await api(`/messages/conversations/${id}/reply`, { method: 'POST', body: JSON.stringify({ body: text }) });
      openConversation(id);
    } catch (err) {
      alert(`Couldn't send: ${err.message}\n\nThis channel needs its access token configured in .env first.`);
    }
  });
}

// ---------- customers (360 profile) ----------
async function renderCustomers() {
  const customers = await api('/customers');
  contentEl.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-filters">
        <input type="text" id="search-customers" placeholder="Search name or phone…">
      </div>
    </div>
    <table>
      <thead><tr><th>Name</th><th>Phone</th><th>Tags</th><th>Last updated</th></tr></thead>
      <tbody id="customers-body">${customerRows(customers)}</tbody>
    </table>
  `;
  document.getElementById('search-customers').addEventListener('input', async (e) => {
    const list = await api(`/customers?q=${encodeURIComponent(e.target.value)}`);
    document.getElementById('customers-body').innerHTML = customerRows(list);
    bindCustomerClicks();
  });
  bindCustomerClicks();
}

function customerRows(customers) {
  return customers.map((c) => `
    <tr class="customer-row" data-id="${c.id}" style="cursor:pointer">
      <td>${c.name || '<span class="mono">unknown</span>'}</td>
      <td class="mono">${c.phone}</td>
      <td>${(c.tags || '').split(',').filter(Boolean).map((t) => `<span class="badge badge-info">${t}</span>`).join(' ') || '—'}</td>
      <td class="mono" style="font-size:11px">${fmtTime(c.updated_at)}</td>
    </tr>`).join('') || `<tr><td colspan="4" class="empty">No customers yet</td></tr>`;
}

function bindCustomerClicks() {
  document.querySelectorAll('.customer-row').forEach((row) => {
    row.addEventListener('click', () => showCustomerProfile(row.dataset.id));
  });
}

async function showCustomerProfile(id) {
  const c = await api(`/customers/${id}`);
  openModal(`
    <h2>${c.name || 'Unknown customer'} <span class="mono" style="font-size:12px; font-weight:400">${c.phone}</span></h2>
    <div class="field">
      <label>Tags (comma-separated)</label>
      <input type="text" id="f-tags" style="width:100%" value="${escapeHtml(c.tags || '')}" placeholder="vip, repeat">
    </div>
    <div class="field"><label>Notes</label><textarea id="f-notes" style="width:100%">${escapeHtml(c.notes || '')}</textarea></div>

    <p class="section-title">Orders (${c.orders.length})</p>
    ${c.orders.map((o) => `<div class="ticket-comment"><div class="meta">${o.order_number} · ${o.brand}</div>${statusBadge(o.status)} ৳${o.total_amount}</div>`).join('') || '<p class="empty">No orders</p>'}

    <p class="section-title">Calls (${c.calls.length})</p>
    ${c.calls.map((call) => `<div class="ticket-comment"><div class="meta">${fmtTime(call.started_at)} · ${call.agent_name || 'unassigned'}</div>${statusBadge(call.status)} ${fmtDuration(call.duration_seconds)}</div>`).join('') || '<p class="empty">No calls</p>'}

    <p class="section-title">Tickets (${c.tickets.length})</p>
    ${c.tickets.map((t) => `<div class="ticket-comment"><div class="meta">${fmtTime(t.created_at)}</div>${t.subject} ${statusBadge(t.status)}</div>`).join('') || '<p class="empty">No tickets</p>'}

    <div class="modal-actions">
      <button class="btn btn-ghost" id="cancel">Close</button>
      <button class="btn" id="save">Save</button>
    </div>
  `);
  document.getElementById('cancel').addEventListener('click', closeModal);
  document.getElementById('save').addEventListener('click', async () => {
    await api(`/customers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ tags: document.getElementById('f-tags').value.trim(), notes: document.getElementById('f-notes').value.trim() }),
    });
    closeModal();
  });
}

// ---------- reports ----------
async function renderReports() {
  const [byHour, missed, perf] = await Promise.all([
    api('/dashboard/calls-by-hour'),
    api('/dashboard/missed-calls'),
    api('/agents/reports/performance-today'),
  ]);
  const maxTotal = Math.max(1, ...byHour.map((h) => h.total));

  contentEl.innerHTML = `
    <p class="section-title">Call volume by hour — today</p>
    <div class="card" style="padding:20px 18px 10px">
      <div style="display:flex; align-items:flex-end; gap:3px; height:140px;">
        ${byHour.map((h) => `
          <div style="flex:1; display:flex; flex-direction:column; align-items:center; gap:4px;" title="${h.hour}:00 — ${h.total} calls">
            <div style="width:100%; display:flex; flex-direction:column-reverse;">
              <div style="width:100%; background:var(--calm); height:${(h.completed / maxTotal) * 120}px; border-radius:2px 2px 0 0;"></div>
              <div style="width:100%; background:var(--signal); height:${(h.missed / maxTotal) * 120}px;"></div>
            </div>
          </div>
        `).join('')}
      </div>
      <div style="display:flex; justify-content:space-between; margin-top:6px;">
        ${[0, 6, 12, 18, 23].map((h) => `<span class="mono" style="font-size:10px; color:var(--muted)">${String(h).padStart(2, '0')}</span>`).join('')}
      </div>
    </div>

    <p class="section-title">Agent performance — today</p>
    <table>
      <thead><tr><th>Agent</th><th>Calls handled</th><th>Avg handle time</th><th>Tickets resolved</th></tr></thead>
      <tbody>
        ${perf.map((p) => `
          <tr>
            <td>${p.name}</td>
            <td class="mono">${p.calls_handled}</td>
            <td class="mono">${fmtDuration(Math.round(p.avg_duration_seconds))}</td>
            <td class="mono">${p.tickets_resolved}</td>
          </tr>`).join('') || `<tr><td colspan="4" class="empty">No data yet</td></tr>`}
      </tbody>
    </table>

    <p class="section-title">Missed calls today — needs callback</p>
    <table>
      <thead><tr><th>When</th><th>Number</th><th>Customer</th></tr></thead>
      <tbody>
        ${missed.map((m) => `
          <tr>
            <td class="mono">${fmtTime(m.started_at)}</td>
            <td class="mono">${m.phone_number}</td>
            <td>${m.customer_name || '<span class="mono">unknown</span>'}</td>
          </tr>`).join('') || `<tr><td colspan="3" class="empty">No missed calls today</td></tr>`}
      </tbody>
    </table>
  `;
}

// ---------- real-time: screen-pop + agent identity ----------
const socket = io();

function myExtension() { return localStorage.getItem('agent_extension') || ''; }

function promptExtension() {
  const ext = window.prompt('Which extension is this workstation? (leave blank to just observe)', myExtension());
  if (ext !== null) {
    localStorage.setItem('agent_extension', ext.trim());
    if (ext.trim()) socket.emit('register', ext.trim());
  }
}
document.getElementById('whoami-btn').addEventListener('click', promptExtension);
if (myExtension()) socket.emit('register', myExtension());

socket.on('incoming-call', (payload) => {
  const pop = document.getElementById('call-pop');
  const cust = payload.customer || {};
  pop.innerHTML = `
    <div class="cp-head"><span class="cp-ring"></span>Incoming call</div>
    <div class="cp-name">${cust.name || 'Unknown caller'}</div>
    <div class="cp-phone">${payload.phone_number}</div>
    ${cust.tags ? `<div class="cp-row">Tags: ${cust.tags}</div>` : ''}
    <div class="cp-row">Open tickets: ${payload.open_tickets ?? 0}</div>
    ${payload.last_order ? `<div class="cp-row">Last order: ${payload.last_order.order_number} (${payload.last_order.status})</div>` : ''}
    ${payload.ivr_path && payload.ivr_path.length ? `<div class="cp-row">IVR: pressed ${payload.ivr_path.map((e) => e.digits_pressed).join(' → ')}</div>` : ''}
    <button class="btn btn-ghost cp-close" id="cp-close">Dismiss</button>
  `;
  pop.classList.add('open');
  document.getElementById('cp-close').addEventListener('click', () => pop.classList.remove('open'));
  setTimeout(() => pop.classList.remove('open'), 20000);
});

socket.on('new-message', () => {
  const active = document.querySelector('.nav-item.active');
  if (active && active.dataset.view === 'messages') renderMessages();
});

// ---------- init ----------
render('overview');
