const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'crm.sqlite');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Apply schema on every boot \u2014 CREATE TABLE IF NOT EXISTS, so safe to re-run
const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

// Safe migration for databases created before customer/skill/IVR columns
// existed -- CREATE TABLE IF NOT EXISTS won't add columns to an existing
// table, so patch them in individually if missing.
function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}
ensureColumn('agents', 'skills', `skills TEXT DEFAULT 'inbound'`);
ensureColumn('calls', 'customer_id', `customer_id INTEGER REFERENCES customers(id)`);
ensureColumn('calls', 'ivr_path', `ivr_path TEXT`);
ensureColumn('calls', 'queue', `queue TEXT`);
ensureColumn('orders', 'customer_id', `customer_id INTEGER REFERENCES customers(id)`);
ensureColumn('tickets', 'customer_id', `customer_id INTEGER REFERENCES customers(id)`);

module.exports = db;
