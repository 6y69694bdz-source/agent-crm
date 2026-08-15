require('dotenv').config();
const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/agents', require('./routes/agents'));
app.use('/api/calls', require('./routes/calls'));
app.use('/api/tickets', require('./routes/tickets'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/ivr', require('./routes/ivr'));

app.get('/health', (req, res) => res.json({ ok: true }));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
app.set('io', io);

// Each agent's browser tells us which extension it's operating, so
// call-ringing screen-pops and other agent-targeted events can be routed
// to the right person via io.to(`ext:<extension>`).
io.on('connection', (socket) => {
  socket.on('register', (extension) => {
    if (extension) socket.join(`ext:${extension}`);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Agent CRM running on http://localhost:${PORT}`);
});
