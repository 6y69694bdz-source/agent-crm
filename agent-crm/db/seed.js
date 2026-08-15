// Seeds demo data so the app is browsable immediately.
// Safe to re-run: clears existing rows first.
require('dotenv').config();
const db = require('./db');

const clear = db.transaction(() => {
  db.exec(`
    DELETE FROM ticket_comments;
    DELETE FROM tickets;
    DELETE FROM calls;
    DELETE FROM agent_status_log;
    DELETE FROM orders;
    DELETE FROM agents;
  `);
});

const seed = db.transaction(() => {
  const agents = [
    ['Rafiq Islam', 'rafiq@lovenmart.com.bd', '101', 'supervisor', 'online', '#4C9A8C', 'inbound,outbound,messaging'],
    ['Sumaiya Akter', 'sumaiya@glozzybd.com', '102', 'agent', 'on_call', '#3B6EA5', 'inbound'],
    ['Tanvir Hasan', 'tanvir@lovenmart.com.bd', '103', 'agent', 'break', '#E5533D', 'outbound'],
    ['Nusrat Jahan', 'nusrat@glozzybd.com', '104', 'agent', 'offline', '#8B6BB5', 'messaging'],
  ];
  const insertAgentFull = db.prepare(
    `INSERT INTO agents (name, email, phone_extension, role, status, avatar_color, skills) VALUES (?,?,?,?,?,?,?)`
  );
  const agentIds = agents.map((a) => insertAgentFull.run(...a).lastInsertRowid);

  const insertCustomer = db.prepare(`INSERT INTO customers (phone, name, tags) VALUES (?,?,?)`);
  const custIds = {
    farhana: insertCustomer.run('01711000111', 'Farhana Rahman', 'vip').lastInsertRowid,
    kamrul: insertCustomer.run('01811000222', 'Kamrul Hasan', '').lastInsertRowid,
    shirin: insertCustomer.run('01911000333', 'Shirin Akter', 'repeat').lastInsertRowid,
    imran: insertCustomer.run('01611000444', 'Imran Kabir', '').lastInsertRowid,
  };

  const insertOrder = db.prepare(
    `INSERT INTO orders (nuport_order_id, order_number, customer_name, customer_phone, status, total_amount, courier, brand, customer_id) VALUES (?,?,?,?,?,?,?,?,?)`
  );
  const orders = [
    ['NP-88123', 'LM-4521', 'Farhana Rahman', '01711000111', 'in_transit', 1450, 'Pathao', 'Loven Mart', custIds.farhana],
    ['NP-88124', 'GZ-1092', 'Kamrul Hasan', '01811000222', 'pending', 2300, 'RedX', 'Glozzy', custIds.kamrul],
    ['NP-88125', 'LM-4522', 'Shirin Akter', '01911000333', 'delivered', 890, 'Steadfast', 'Loven Mart', custIds.shirin],
    ['NP-88126', 'GZ-1093', 'Imran Kabir', '01611000444', 'returned', 1750, 'Carrybee', 'Glozzy', custIds.imran],
  ];
  const orderIds = orders.map((o) => insertOrder.run(...o).lastInsertRowid);

  const insertIvr = db.prepare(
    `INSERT INTO ivr_events (phone_number, digits_pressed, menu_node, created_at) VALUES (?,?,?, datetime('now', ?))`
  );
  insertIvr.run('01711000111', '2', 'main_menu', '-2 hours 1 minute'); // "pressed 2 for order status" before the call below

  const insertCall = db.prepare(
    `INSERT INTO calls (agent_id, customer_id, direction, phone_number, duration_seconds, status, order_id, ivr_path, queue, started_at) VALUES (?,?,?,?,?,?,?,?,?, datetime('now', ?))`
  );
  insertCall.run(agentIds[1], custIds.farhana, 'inbound', '01711000111', 184, 'completed', orderIds[0], 'main_menu:2', 'inbound', '-2 hours');
  insertCall.run(agentIds[2], custIds.kamrul, 'outbound', '01811000222', 0, 'missed', orderIds[1], null, 'outbound', '-90 minutes');
  insertCall.run(agentIds[0], custIds.shirin, 'inbound', '01911000333', 302, 'completed', orderIds[2], null, 'inbound', '-40 minutes');
  insertCall.run(agentIds[1], custIds.imran, 'outbound', '01611000444', 76, 'completed', orderIds[3], null, 'outbound', '-10 minutes');

  const insertStatus = db.prepare(
    `INSERT INTO agent_status_log (agent_id, status, reason, started_at, ended_at) VALUES (?,?,?, datetime('now', ?), ?)`
  );
  insertStatus.run(agentIds[2], 'break', 'lunch', '-20 minutes', null);
  insertStatus.run(agentIds[0], 'online', null, '-6 hours', null);

  const insertTicket = db.prepare(
    `INSERT INTO tickets (subject, description, status, priority, agent_id, order_id, customer_phone, customer_id) VALUES (?,?,?,?,?,?,?,?)`
  );
  const t1 = insertTicket.run(
    'Wrong item delivered',
    'Customer received a different shade than ordered.',
    'in_progress', 'high', agentIds[1], orderIds[0], '01711000111', custIds.farhana
  ).lastInsertRowid;
  insertTicket.run(
    'Delayed delivery complaint',
    'Order pending 3 days past promised date.',
    'open', 'urgent', agentIds[2], orderIds[1], '01811000222', custIds.kamrul
  );
  insertTicket.run(
    'Refund request',
    'Customer wants refund after return was received.',
    'open', 'normal', null, orderIds[3], '01611000444', custIds.imran
  );

  db.prepare(
    `INSERT INTO ticket_comments (ticket_id, agent_id, comment) VALUES (?,?,?)`
  ).run(t1, agentIds[1], 'Contacted customer, arranging exchange via Pathao reverse pickup.');

  // A sample omnichannel conversation so the Messages tab isn't empty
  const convo = db.prepare(
    `INSERT INTO conversations (customer_id, channel, channel_thread_id, status, assigned_agent_id) VALUES (?,?,?,?,?)`
  ).run(custIds.shirin, 'facebook', 'demo-psid-001', 'open', agentIds[3]).lastInsertRowid;
  const insertMsg = db.prepare(
    `INSERT INTO messages (conversation_id, direction, sender_name, body, created_at) VALUES (?,?,?,?, datetime('now', ?))`
  );
  insertMsg.run(convo, 'inbound', 'Shirin Akter', 'Amar order ta kobe delivery hobe?', '-30 minutes');
  insertMsg.run(convo, 'outbound', 'agent', 'Apnar order ta আজকে delivery hoye গেছে, ধন্যবাদ!', '-25 minutes');
});

clear();
seed();
console.log('Seed complete.');
