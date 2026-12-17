'use strict';
/** Database layer: SQLite through Node's built-in node:sqlite. Creates the tables on first run. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'clients.db');
const TZ = process.env.APP_TZ || 'Asia/Manila';

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS staff (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin','staff')),
  password_hash TEXT NOT NULL,
  must_change   INTEGER NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1,
  window        TEXT NOT NULL DEFAULT '',
  sections      TEXT NOT NULL DEFAULT '[]',
  created_at    TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  staff_id   INTEGER NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sections (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  name   TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS services (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  section_id   INTEGER NOT NULL REFERENCES sections(id),
  name_en      TEXT NOT NULL,
  name_tl      TEXT NOT NULL,
  requirements TEXT NOT NULL DEFAULT '',
  target_days  INTEGER,
  requestable  INTEGER NOT NULL DEFAULT 1,
  active       INTEGER NOT NULL DEFAULT 1,
  sort         INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS visits (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code         TEXT NOT NULL UNIQUE,
  nonce        TEXT UNIQUE,
  visit_date   TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('registered','waiting','serving','inside','done','no_show','cancelled')),
  source       TEXT NOT NULL CHECK (source IN ('phone','kiosk','online','staff')),
  number       TEXT,
  section_id   INTEGER NOT NULL REFERENCES sections(id),
  service_id   INTEGER NOT NULL REFERENCES services(id),
  name         TEXT NOT NULL,
  sex          TEXT NOT NULL DEFAULT '',
  client_type  TEXT NOT NULL,
  municipality TEXT NOT NULL DEFAULT '',
  barangay     TEXT NOT NULL DEFAULT '',
  contact      TEXT NOT NULL DEFAULT '',
  purpose      TEXT NOT NULL DEFAULT '',
  priority     TEXT NOT NULL DEFAULT '',
  window       TEXT NOT NULL DEFAULT '',
  staff_id     INTEGER REFERENCES staff(id) ON DELETE SET NULL,
  queued_at    TEXT,
  time_in      TEXT,
  called_at    TEXT,
  call_count   INTEGER NOT NULL DEFAULT 0,
  time_out     TEXT,
  remarks      TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_visits_day ON visits (visit_date, status);
CREATE UNIQUE INDEX IF NOT EXISTS ux_visits_number ON visits (visit_date, number) WHERE number IS NOT NULL;

CREATE TABLE IF NOT EXISTS counters (day TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, key));

CREATE TABLE IF NOT EXISTS requests (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  code         TEXT NOT NULL UNIQUE,
  nonce        TEXT UNIQUE,
  source       TEXT NOT NULL,
  visit_id     INTEGER REFERENCES visits(id) ON DELETE SET NULL,
  service_id   INTEGER NOT NULL REFERENCES services(id),
  name         TEXT NOT NULL,
  client_type  TEXT NOT NULL,
  municipality TEXT NOT NULL DEFAULT '',
  barangay     TEXT NOT NULL DEFAULT '',
  contact      TEXT NOT NULL DEFAULT '',
  email        TEXT NOT NULL DEFAULT '',
  details      TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL,
  assigned_to  INTEGER REFERENCES staff(id) ON DELETE SET NULL,
  filed_at     TEXT NOT NULL,
  due_date     TEXT,
  closed_at    TEXT
);
CREATE TABLE IF NOT EXISTS request_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  at         TEXT NOT NULL,
  status     TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  internal   INTEGER NOT NULL DEFAULT 0,
  staff_name TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS feedback (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  nonce       TEXT UNIQUE,
  visit_id    INTEGER UNIQUE REFERENCES visits(id) ON DELETE SET NULL,
  service_id  INTEGER NOT NULL REFERENCES services(id),
  day         TEXT NOT NULL,
  mode        TEXT NOT NULL,
  client_type TEXT NOT NULL,
  sex         TEXT NOT NULL DEFAULT '',
  age         INTEGER,
  region      TEXT NOT NULL DEFAULT '',
  cc1 INTEGER NOT NULL, cc2 INTEGER NOT NULL, cc3 INTEGER NOT NULL,
  sqd0 INTEGER NOT NULL, sqd1 INTEGER NOT NULL, sqd2 INTEGER NOT NULL, sqd3 INTEGER NOT NULL, sqd4 INTEGER NOT NULL,
  sqd5 INTEGER NOT NULL, sqd6 INTEGER NOT NULL, sqd7 INTEGER NOT NULL, sqd8 INTEGER NOT NULL,
  suggestion  TEXT NOT NULL DEFAULT '',
  email       TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_feedback_day ON feedback (day);

CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, staff_name TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT ''
);
`);

// ---- time (always the office's time zone, stored as "YYYY-MM-DD HH:MM:SS")
const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
function now(d = new Date()) {
  const p = Object.fromEntries(parts.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
const today = () => now().slice(0, 10);
/** Adds working days (Monday to Friday) to a YYYY-MM-DD date. Holidays are not known to the system. */
function addWorkingDays(day, n) {
  const d = new Date(day + 'T00:00:00Z');
  while (n > 0) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) n--; }
  return d.toISOString().slice(0, 10);
}

// ---- passwords
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [, salt, hash] = String(stored).split('$');
  const a = crypto.scryptSync(String(pw), Buffer.from(salt, 'hex'), 64);
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ---- first-run data
const { SECTIONS, SERVICES } = require('./defaults');
if (!db.prepare('SELECT 1 FROM sections LIMIT 1').get()) tx(() => {
  const ids = {};
  for (const [prefix, name] of SECTIONS) ids[prefix] = db.prepare('INSERT INTO sections (name, prefix) VALUES (?, ?)').run(name, prefix).lastInsertRowid;
  SERVICES.forEach(([prefix, en, tl, requestable], i) => db.prepare('INSERT INTO services (section_id, name_en, name_tl, requestable, sort) VALUES (?,?,?,?,?)').run(ids[prefix], en, tl, requestable, i + 1));
});
const DEFAULT_SETTINGS = {
  office_name: 'DAR Batangas', office_address: '', office_contact: '', office_hours: 'Lunes hanggang Biyernes / Monday to Friday, 8:00 AM to 5:00 PM',
  windows: 'Window 1\nWindow 2\nWindow 3', office_key: crypto.randomBytes(6).toString('hex'),
  prepared_by: '', prepared_by_position: '', noted_by: '', noted_by_position: ''
};
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run(k, v);

// ---- forgotten admin password: set ADMIN_RESET_USERNAME + ADMIN_RESET_PASSWORD, restart, sign in, then delete both
(() => {
  const pw = process.env.ADMIN_RESET_PASSWORD, user = process.env.ADMIN_RESET_USERNAME;
  if (!pw || !user || pw.length < 8) return;
  const mark = crypto.createHash('sha256').update(user + '\0' + pw).digest('hex');
  if (db.prepare("SELECT 1 FROM settings WHERE key = 'reset_mark' AND value = ?").get(mark)) return;
  const r = db.prepare("UPDATE staff SET password_hash = ?, must_change = 1, active = 1 WHERE username = ? AND role = 'admin'").run(hashPassword(pw), user);
  if (r.changes) {
    db.prepare('DELETE FROM sessions WHERE staff_id = (SELECT id FROM staff WHERE username = ?)').run(user);
    db.prepare("INSERT INTO settings (key, value) VALUES ('reset_mark', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(mark);
    console.log('Administrator password was reset from the environment variables.');
  }
})();

module.exports = { db, tx, now, today, addWorkingDays, hashPassword, verifyPassword, DB_PATH };
