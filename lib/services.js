'use strict';
/** Business rules: visits and queue, requests, feedback, settings, staff. */
const crypto = require('node:crypto');
const { db, tx, now, today, addWorkingDays, hashPassword, verifyPassword } = require('./db');
const D = require('./defaults');
const csm = require('./csm');

class HttpError extends Error { constructor(status, message, field) { super(message); this.status = status; this.field = field; } }
const bad = (msg, field) => { throw new HttpError(400, msg, field); };

// ---------------------------------------------------------------- small helpers
const text = (v, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u0009\u000B-\u001F]/g, ' ').trim().slice(0, max) : '');
const oneOf = (v, list, fallback = '') => (list.includes(v) ? v : fallback);
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no 0/O, 1/I/L: easy to read aloud and copy by hand
const randomCode = (n) => Array.from({ length: n }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
const cleanCode = (v) => text(v, 40).toUpperCase().replace(/[^A-Z0-9]/g, '');
const TYPE_KEYS = D.CLIENT_TYPES.map((x) => x[0]);
const PRIO_KEYS = D.PRIORITIES.map((x) => x[0]);
const STATUS_KEYS = D.REQUEST_STATUSES.map((x) => x[0]);
const nonceOf = (b) => { const n = text(b.nonce, 64); return /^[A-Za-z0-9-]{8,64}$/.test(n) ? n : null; };

function log(staff, action, detail = '') {
  db.prepare('INSERT INTO activity (at, staff_name, action, detail) VALUES (?,?,?,?)').run(now(), staff ? staff.name : 'System', action, text(detail, 300));
}
function getSettings() { return Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value])); }
const windows = () => getSettings().windows.split('\n').map((s) => s.trim()).filter(Boolean);
const sections = (all) => db.prepare(`SELECT * FROM sections ${all ? '' : 'WHERE active = 1'} ORDER BY id`).all();
const services = (all) => db.prepare(`SELECT s.*, x.name AS section, x.prefix FROM services s JOIN sections x ON x.id = s.section_id ${all ? '' : 'WHERE s.active = 1 AND x.active = 1'} ORDER BY s.sort, s.id`).all();
const keyOk = (k) => { const a = Buffer.from(text(k, 64)), b = Buffer.from(getSettings().office_key); return a.length === b.length && crypto.timingSafeEqual(a, b); };

function person(b, { needSex = true } = {}) {
  const name = text(b.name, 120);
  if (name.length < 2) bad('Enter the full name.', 'name');
  const client_type = oneOf(b.client_type, TYPE_KEYS) || bad('Choose the client type.', 'client_type');
  const sex = oneOf(b.sex, ['Male', 'Female']);
  if (needSex && !sex) bad('Choose male or female.', 'sex');
  const contact = text(b.contact, 40);
  if (contact && !/^[0-9+()\-\s/]{7,40}$/.test(contact)) bad('Enter a valid contact number, such as 0917 123 4567.', 'contact');
  const municipality = oneOf(b.municipality, D.MUNICIPALITIES) || bad('Choose the city or municipality.', 'municipality');
  return { name, client_type, sex, contact, municipality, barangay: text(b.barangay, 80) };
}
function serviceOf(id) {
  return db.prepare('SELECT s.*, x.prefix FROM services s JOIN sections x ON x.id = s.section_id WHERE s.id = ? AND s.active = 1 AND x.active = 1').get(Number(id) || 0) || bad('Choose the service you need.', 'service_id');
}

// ---------------------------------------------------------------- visits and queue
const VISIT_SQL = `SELECT v.*, s.name_en AS service, s.name_tl AS service_tl, x.name AS section, x.prefix, t.name AS staff_name
  FROM visits v JOIN services s ON s.id = v.service_id JOIN sections x ON x.id = v.section_id LEFT JOIN staff t ON t.id = v.staff_id`;
const visitById = (id) => db.prepare(`${VISIT_SQL} WHERE v.id = ?`).get(id) || (() => { throw new HttpError(404, 'This visit was not found.'); })();
const visitByCode = (c) => db.prepare(`${VISIT_SQL} WHERE v.code = ?`).get(cleanCode(c)) || (() => { throw new HttpError(404, 'We could not find that code. Check the letters and numbers, then try again.'); })();

/** Next number of the day for a section, for example L-007. Must run inside a transaction. */
function nextNumber(day, prefix) {
  const r = db.prepare('INSERT INTO counters (day, key, n) VALUES (?, ?, 1) ON CONFLICT (day, key) DO UPDATE SET n = n + 1 RETURNING n').get(day, prefix);
  return `${prefix}-${String(r.n).padStart(3, '0')}`;
}

/** mode: "queue" gives a number now, "register" keeps it until the client arrives, "log" only records the visit. */
function addVisit(b, { source, mode, staff }) {
  const nonce = nonceOf(b);
  if (nonce) { const old = db.prepare('SELECT id FROM visits WHERE nonce = ?').get(nonce); if (old) return visitById(old.id); }
  const sv = serviceOf(b.service_id);
  let day = today();
  if (mode === 'register') {
    day = isDay(b.visit_date) ? b.visit_date : bad('Choose the day of your visit.', 'visit_date');
    if (day < today() || day > addWorkingDays(today(), 22)) bad('Choose a day from today up to one month ahead.', 'visit_date');
    if ([0, 6].includes(new Date(day + 'T00:00:00Z').getUTCDay())) bad('The office is closed on Saturday and Sunday. Choose a weekday.', 'visit_date');
  }
  const p = person(b);
  if (source !== 'staff' && b.consent !== true) bad('Please agree to the privacy notice to continue.', 'consent');
  const id = tx(() => {
    const t = now(), status = mode === 'queue' ? 'waiting' : mode === 'log' ? 'inside' : 'registered';
    const number = mode === 'queue' ? nextNumber(day, sv.prefix) : null;
    return db.prepare(`INSERT INTO visits (code, nonce, visit_date, status, source, number, section_id, service_id, name, sex, client_type, municipality, barangay, contact, purpose, priority, staff_id, queued_at, time_in, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(randomCode(8), nonce, day, status, source, number, sv.section_id, sv.id, p.name, p.sex, p.client_type, p.municipality, p.barangay, p.contact,
      text(b.purpose, 300), oneOf(b.priority, PRIO_KEYS), mode === 'log' && staff ? staff.id : null, mode === 'queue' ? t : null, mode === 'register' ? null : t, t).lastInsertRowid;
  });
  return visitById(id);
}

/** A client who registered at home has arrived: give a number and start the time in. */
function arrive(visit) {
  if (visit.status !== 'registered') return visit;
  tx(() => {
    const t = now(), day = today();
    db.prepare("UPDATE visits SET status = 'waiting', visit_date = ?, number = ?, queued_at = ?, time_in = ? WHERE id = ? AND status = 'registered'").run(day, nextNumber(day, visit.prefix), t, t, visit.id);
  });
  return visitById(visit.id);
}

const PRIORITY_FIRST = "CASE WHEN v.priority <> '' THEN 0 ELSE 1 END, v.queued_at, v.id";
function aheadOf(v) {
  if (v.status !== 'waiting') return 0;
  const list = db.prepare(`SELECT v.id FROM visits v WHERE v.visit_date = ? AND v.status = 'waiting' AND v.section_id = ? ORDER BY ${PRIORITY_FIRST}`).all(v.visit_date, v.section_id);
  return Math.max(0, list.findIndex((x) => x.id === v.id));
}
function ticket(v) {
  return {
    code: v.code, number: v.number, status: v.status, visit_date: v.visit_date, section: v.section, service: v.service, service_tl: v.service_tl, service_id: v.service_id,
    priority: !!v.priority, window: v.status === 'serving' ? v.window : '', call_count: v.call_count, ahead: aheadOf(v), time_in: v.time_in, time_out: v.time_out,
    feedback_given: !!db.prepare('SELECT 1 FROM feedback WHERE visit_id = ?').get(v.id)
  };
}
function display() {
  const day = today();
  return {
    time: now(),
    serving: db.prepare("SELECT v.id, v.number, v.window, v.call_count, v.called_at, x.name AS section FROM visits v JOIN sections x ON x.id = v.section_id WHERE v.visit_date = ? AND v.status = 'serving' AND v.number IS NOT NULL ORDER BY v.called_at DESC, v.id DESC LIMIT 12").all(day),
    waiting: db.prepare(`SELECT v.number, v.priority <> '' AS priority FROM visits v WHERE v.visit_date = ? AND v.status = 'waiting' ORDER BY ${PRIORITY_FIRST} LIMIT 24`).all(day),
    waiting_total: db.prepare("SELECT COUNT(*) AS n FROM visits WHERE visit_date = ? AND status = 'waiting'").get(day).n
  };
}

function queueView(staff) {
  const day = today();
  const pick = (status, order) => db.prepare(`${VISIT_SQL} WHERE v.visit_date = ? AND v.status = ? ORDER BY ${order}`).all(day, status);
  return {
    window: staff.window, sections: JSON.parse(staff.sections),
    waiting: pick('waiting', PRIORITY_FIRST), serving: pick('serving', 'v.called_at DESC'), inside: pick('inside', 'v.time_in DESC'),
    registered: pick('registered', 'v.name COLLATE NOCASE'), missed: pick('no_show', 'v.called_at DESC'),
    done: db.prepare("SELECT COUNT(*) AS n FROM visits WHERE visit_date = ? AND status = 'done'").get(day).n
  };
}
function setStation(staff, b) {
  const win = oneOf(text(b.window, 60), windows()) || bad('Choose your window.', 'window');
  const valid = sections().map((s) => s.id);
  const ids = [...new Set((Array.isArray(b.sections) ? b.sections : []).map(Number))].filter((i) => valid.includes(i));
  if (!ids.length) bad('Choose at least one section to serve.', 'sections');
  db.prepare('UPDATE staff SET window = ?, sections = ? WHERE id = ?').run(win, JSON.stringify(ids), staff.id);
  return { window: win, sections: ids };
}
function call(staff, id) {
  if (!staff.window) bad('Choose your window first.');
  return tx(() => {
    const current = db.prepare("SELECT number FROM visits WHERE visit_date = ? AND status = 'serving' AND window = ?").get(today(), staff.window);
    if (current) throw new HttpError(409, `Finish ${current.number} at ${staff.window} before calling the next client.`);
    let target = id;
    if (!target) {
      const ids = JSON.parse(staff.sections);
      if (!ids.length) bad('Choose the sections you serve first.');
      const r = db.prepare(`SELECT v.id FROM visits v WHERE v.visit_date = ? AND v.status = 'waiting' AND v.section_id IN (${ids.map(() => '?').join(',')}) ORDER BY ${PRIORITY_FIRST} LIMIT 1`).get(today(), ...ids);
      if (!r) throw new HttpError(404, 'No one is waiting for your sections.');
      target = r.id;
    }
    const r = db.prepare("UPDATE visits SET status = 'serving', window = ?, staff_id = ?, called_at = ?, call_count = call_count + 1 WHERE id = ? AND visit_date = ? AND status IN ('waiting','no_show') AND number IS NOT NULL").run(staff.window, staff.id, now(), target, today());
    if (!r.changes) throw new HttpError(409, 'Another window already called this client.');
    return visitById(target);
  });
}
function visitAction(staff, id, action, b) {
  const v = visitById(id);
  const need = (...st) => { if (!st.includes(v.status)) throw new HttpError(409, 'This client was already updated by someone else. The list is now refreshed.'); };
  const set = (sql, ...p) => db.prepare(`UPDATE visits SET ${sql} WHERE id = ?`).run(...p, id);
  if (action === 'call') return call(staff, id);
  else if (action === 'recall') { need('serving'); set('call_count = call_count + 1, called_at = ?', now()); }
  else if (action === 'done') { need('serving', 'inside'); set("status = 'done', time_out = ?, staff_id = ?", now(), staff.id); }
  else if (action === 'no_show') { need('serving', 'waiting'); set("status = 'no_show'"); }
  else if (action === 'arrive') { need('registered'); return arrive(v); }
  else if (action === 'cancel') { need('registered', 'waiting'); set("status = 'cancelled'"); log(staff, 'Visit cancelled', `${v.number || v.code} ${v.name}`); }
  else if (action === 'transfer') {
    need('serving', 'waiting');
    const x = db.prepare('SELECT * FROM sections WHERE id = ? AND active = 1').get(Number(b.section_id) || 0) || bad('Choose the section.', 'section_id');
    if (x.id === v.section_id) bad('The client is already in that section.', 'section_id');
    set("status = 'waiting', section_id = ?, window = '', queued_at = ?, remarks = TRIM(remarks || ' ' || ?)", x.id, now(), `Sent from ${v.section}.`);
  } else throw new HttpError(404, 'Unknown action.');
  return visitById(id);
}
function editVisit(staff, id, b) {
  const v = visitById(id), p = person(b, { needSex: false }), sv = serviceOf(b.service_id);
  db.prepare('UPDATE visits SET name=?, sex=?, client_type=?, contact=?, municipality=?, barangay=?, service_id=?, purpose=?, remarks=? WHERE id=?')
    .run(p.name, p.sex, p.client_type, p.contact, p.municipality, p.barangay, sv.id, text(b.purpose, 300), text(b.remarks, 300), id);
  log(staff, 'Logbook entry edited', `${v.number || v.code} ${v.name}`);
  return visitById(id);
}
function deleteVisit(staff, id) {
  const v = visitById(id);
  db.prepare('DELETE FROM visits WHERE id = ?').run(id);
  log(staff, 'Logbook entry deleted', `${v.visit_date} ${v.number || v.code}`);
  return { ok: true };
}
function range(q) {
  const from = isDay(q.from) ? q.from : today(), to = isDay(q.to) ? q.to : from;
  return from <= to ? [from, to] : [to, from];
}
const like = (s) => `%${s.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
function listVisits(q) {
  const [from, to] = range(q), where = ['v.visit_date BETWEEN ? AND ?'], p = [from, to];
  const s = text(q.q, 80);
  if (s) { where.push("(v.name LIKE ? ESCAPE '\\' OR v.number LIKE ? ESCAPE '\\' OR v.code LIKE ? ESCAPE '\\' OR v.purpose LIKE ? ESCAPE '\\')"); p.push(like(s), like(s), like(s), like(s)); }
  if (Number(q.section)) { where.push('v.section_id = ?'); p.push(Number(q.section)); }
  if (q.arrived === '1') where.push('v.time_in IS NOT NULL');
  return db.prepare(`${VISIT_SQL} WHERE ${where.join(' AND ')} ORDER BY v.visit_date DESC, v.time_in DESC, v.id DESC LIMIT 5000`).all(...p);
}
/** Once a day passes, close what was left open so the logbook stays accurate. */
function closeOldDays() {
  const d = today();
  db.prepare("UPDATE visits SET status = 'no_show' WHERE visit_date < ? AND status IN ('waiting','registered')").run(d);
  db.prepare("UPDATE visits SET status = 'done', remarks = TRIM(remarks || ' No time out recorded.') WHERE visit_date < ? AND status IN ('serving','inside')").run(d);
  db.prepare('DELETE FROM counters WHERE day < ?').run(d);
}

// ---------------------------------------------------------------- requests
const REQ_SQL = `SELECT r.*, s.name_en AS service, s.name_tl AS service_tl, x.name AS section, t.name AS assigned_name
  FROM requests r JOIN services s ON s.id = r.service_id JOIN sections x ON x.id = s.section_id LEFT JOIN staff t ON t.id = r.assigned_to`;
const reqById = (id) => db.prepare(`${REQ_SQL} WHERE r.id = ?`).get(id) || (() => { throw new HttpError(404, 'This request was not found.'); })();
const statusName = (k) => (D.REQUEST_STATUSES.find((s) => s[0] === k) || ['', k])[1];
function addEvent(id, status, note, internal, staff) {
  db.prepare('INSERT INTO request_events (request_id, at, status, note, internal, staff_name) VALUES (?,?,?,?,?,?)').run(id, now(), status, note, internal ? 1 : 0, staff ? staff.name : '');
}
function addRequest(b, { source, staff }) {
  const nonce = nonceOf(b);
  if (nonce) { const old = db.prepare('SELECT id FROM requests WHERE nonce = ?').get(nonce); if (old) return reqById(old.id); }
  const sv = serviceOf(b.service_id);
  if (!sv.requestable) bad('This service cannot be filed as a request. Please visit the office.', 'service_id');
  const details = text(b.details, 1500);
  if (details.length < 5) bad('Describe what you need, such as the title number or lot location.', 'details');
  const p = person(b, { needSex: false });
  if (!p.contact) bad('Enter a contact number so the office can reach you.', 'contact');
  const email = text(b.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad('Enter a valid email address, or leave it blank.', 'email');
  if (source !== 'staff' && b.consent !== true) bad('Please agree to the privacy notice to continue.', 'consent');
  const visit = b.visit_code ? db.prepare('SELECT id FROM visits WHERE code = ?').get(cleanCode(b.visit_code)) : null;
  const id = tx(() => {
    const t = now();
    const rid = db.prepare(`INSERT INTO requests (code, nonce, source, visit_id, service_id, name, client_type, municipality, barangay, contact, email, details, status, filed_at, due_date) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'received',?,?)`)
      .run(randomCode(10), nonce, source, visit ? visit.id : null, sv.id, p.name, p.client_type, p.municipality, p.barangay, p.contact, email, details, t, sv.target_days ? addWorkingDays(t.slice(0, 10), sv.target_days) : null).lastInsertRowid;
    addEvent(rid, 'received', '', false, staff);
    return rid;
  });
  if (staff) log(staff, 'Request filed', reqById(id).code);
  return reqById(id);
}
const prettyCode = (c) => `DAR-${c.slice(0, 5)}-${c.slice(5)}`;
const initials = (name) => name.split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase() + '.').join(' ');
function track(code) {
  let c = cleanCode(code);
  if (c.length === 13 && c.startsWith('DAR')) c = c.slice(3);
  const r = db.prepare(`${REQ_SQL} WHERE r.code = ?`).get(c);
  if (!r) throw new HttpError(404, 'We could not find that tracking number. Check the letters and numbers, then try again.');
  return {
    code: prettyCode(r.code), initials: initials(r.name), service: r.service, service_tl: r.service_tl, section: r.section, status: r.status, filed_at: r.filed_at, due_date: D.CLOSED.includes(r.status) ? null : r.due_date, closed_at: r.closed_at,
    events: db.prepare('SELECT at, status, note FROM request_events WHERE request_id = ? AND internal = 0 ORDER BY id DESC').all(r.id)
  };
}
function listRequests(q) {
  const where = ['1=1'], p = [], s = text(q.q, 80);
  if (s) {
    let c = cleanCode(s); if (c.startsWith('DAR') && c.length > 3) c = c.slice(3);
    where.push("(r.name LIKE ? ESCAPE '\\' OR r.details LIKE ? ESCAPE '\\' OR r.contact LIKE ? ESCAPE '\\' OR (? <> '' AND r.code LIKE ?))"); p.push(like(s), like(s), like(s), c, `%${c}%`);
  }
  const closed = D.CLOSED.map((x) => `'${x}'`).join(',');
  if (STATUS_KEYS.includes(q.status)) { where.push('r.status = ?'); p.push(q.status); }
  else if (q.status === 'open') where.push(`r.status NOT IN (${closed})`);
  else if (q.status === 'overdue') { where.push(`r.status NOT IN (${closed}) AND r.due_date < ?`); p.push(today()); }
  if (Number(q.section)) { where.push('s.section_id = ?'); p.push(Number(q.section)); }
  if (isDay(q.from) || isDay(q.to)) { const [f, t] = range({ from: q.from || '2000-01-01', to: q.to || '2999-12-31' }); where.push('substr(r.filed_at,1,10) BETWEEN ? AND ?'); p.push(f, t); }
  return db.prepare(`${REQ_SQL} WHERE ${where.join(' AND ')} ORDER BY r.id DESC LIMIT 5000`).all(...p).map(decorate);
}
const decorate = (r) => ({ ...r, tracking: prettyCode(r.code), overdue: !D.CLOSED.includes(r.status) && !!r.due_date && r.due_date < today() });
const requestDetail = (id) => ({ request: decorate(reqById(id)), events: db.prepare('SELECT * FROM request_events WHERE request_id = ? ORDER BY id DESC').all(id) });
function updateRequest(staff, id, b) {
  const r = reqById(id);
  const status = oneOf(b.status, STATUS_KEYS) || bad('Choose a status.', 'status');
  const note = text(b.note, 600), internal = b.internal === true;
  const due = b.due_date ? (isDay(b.due_date) ? b.due_date : bad('Enter a valid date.', 'due_date')) : null;
  const who = Number(b.assigned_to) ? (db.prepare('SELECT id FROM staff WHERE id = ? AND active = 1').get(Number(b.assigned_to)) || bad('Choose an active staff member.', 'assigned_to')).id : null;
  if (['needs', 'declined'].includes(status) && status !== r.status && (!note || internal)) bad('Write a note the client can read, so they know what to do next.', 'note');
  tx(() => {
    const closed = D.CLOSED.includes(status);
    db.prepare('UPDATE requests SET status = ?, due_date = ?, assigned_to = ?, closed_at = ? WHERE id = ?').run(status, due, who, closed ? r.closed_at || now() : null, id);
    if (status !== r.status) { addEvent(id, status, internal ? '' : note, false, staff); if (internal && note) addEvent(id, status, note, true, staff); } else if (note) addEvent(id, status, note, internal, staff);
  });
  if (status !== r.status) log(staff, `Request set to ${statusName(status)}`, `${prettyCode(r.code)} ${r.name}`);
  return requestDetail(id);
}
function deleteRequest(staff, id) {
  const r = reqById(id);
  db.prepare('DELETE FROM requests WHERE id = ?').run(id);
  log(staff, 'Request deleted', prettyCode(r.code));
  return { ok: true };
}

// ---------------------------------------------------------------- feedback
function addFeedback(b, mode) {
  const nonce = nonceOf(b);
  if (nonce && db.prepare('SELECT 1 FROM feedback WHERE nonce = ?').get(nonce)) return { ok: true };
  const visit = b.visit_code ? db.prepare('SELECT * FROM visits WHERE code = ?').get(cleanCode(b.visit_code)) : null;
  if (visit && db.prepare('SELECT 1 FROM feedback WHERE visit_id = ?').get(visit.id)) throw new HttpError(409, 'You already answered the survey for this visit. Thank you.');
  const sv = serviceOf(visit ? visit.service_id : b.service_id);
  const client = oneOf(b.client_type, csm.CSM_CLIENT.map((x) => x[0])) || bad('Choose the client type.', 'client_type');
  const pick = (k, vals) => (Number.isInteger(b[k]) && vals.includes(b[k]) ? b[k] : bad('Please answer every question. The unanswered one is marked.', k));
  const cc1 = pick('cc1', [1, 2, 3, 4]);
  const cc2 = cc1 === 4 ? 5 : pick('cc2', [1, 2, 3, 4, 5]), cc3 = cc1 === 4 ? 4 : pick('cc3', [1, 2, 3, 4]);
  const sqd = csm.SQD.map(([k]) => pick(k, [0, 1, 2, 3, 4, 5]));
  const age = b.age === '' || b.age == null ? null : Number(b.age);
  if (age !== null && !(Number.isInteger(age) && age >= 1 && age <= 120)) bad('Enter a valid age, or leave it blank.', 'age');
  const email = text(b.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad('Enter a valid email address, or leave it blank.', 'email');
  db.prepare(`INSERT INTO feedback (nonce, visit_id, service_id, day, mode, client_type, sex, age, region, cc1, cc2, cc3, sqd0, sqd1, sqd2, sqd3, sqd4, sqd5, sqd6, sqd7, sqd8, suggestion, email, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(nonce, visit ? visit.id : null, sv.id, today(), mode, client, oneOf(b.sex, ['Male', 'Female']), age, oneOf(b.region, csm.REGIONS), cc1, cc2, cc3, ...sqd, text(b.suggestion, 1000), email, now());
  return { ok: true };
}

// ---------------------------------------------------------------- dashboard and summary
const minutes = "AVG((julianday(v.called_at) - julianday(v.time_in)) * 1440)";
function dashboard() {
  const d = today(), month = d.slice(0, 8) + '01', one = (sql, ...p) => db.prepare(sql).get(...p).n;
  const closed = D.CLOSED.map((x) => `'${x}'`).join(',');
  const cs = csm.summary(month, d);
  return {
    clients_today: one('SELECT COUNT(*) AS n FROM visits WHERE visit_date = ? AND time_in IS NOT NULL', d),
    waiting: one("SELECT COUNT(*) AS n FROM visits WHERE visit_date = ? AND status = 'waiting'", d),
    wait_minutes: one(`SELECT ${minutes} AS n FROM visits v WHERE v.visit_date = ? AND v.call_count > 0 AND v.called_at IS NOT NULL`, d),
    clients_month: one('SELECT COUNT(*) AS n FROM visits WHERE visit_date BETWEEN ? AND ? AND time_in IS NOT NULL', month, d),
    open_requests: one(`SELECT COUNT(*) AS n FROM requests WHERE status NOT IN (${closed})`),
    overdue: one(`SELECT COUNT(*) AS n FROM requests WHERE status NOT IN (${closed}) AND due_date < ?`, d),
    ready: one("SELECT COUNT(*) AS n FROM requests WHERE status = 'ready'"),
    csm: { responses: cs.responses, pct: cs.overall, rating: cs.rating },
    by_section: db.prepare("SELECT x.name, SUM(v.status = 'waiting') AS waiting, SUM(v.status = 'serving') AS serving, SUM(v.status IN ('done','inside')) AS done FROM sections x LEFT JOIN visits v ON v.section_id = x.id AND v.visit_date = ? AND v.time_in IS NOT NULL WHERE x.active = 1 GROUP BY x.id ORDER BY x.id").all(d),
    recent_requests: db.prepare(`${REQ_SQL} WHERE r.status NOT IN (${closed}) ORDER BY (r.due_date IS NULL), r.due_date, r.id LIMIT 6`).all().map(decorate)
  };
}
function clientSummary(q) {
  const [from, to] = range(q), base = 'FROM visits v JOIN services s ON s.id = v.service_id JOIN sections x ON x.id = v.section_id WHERE v.time_in IS NOT NULL AND v.visit_date BETWEEN ? AND ?';
  const group = (expr) => db.prepare(`SELECT ${expr} AS label, COUNT(*) AS n ${base} GROUP BY 1 ORDER BY n DESC, 1`).all(from, to);
  const typeName = Object.fromEntries(D.CLIENT_TYPES.map((t) => [t[0], t[1]])), prioName = Object.fromEntries(D.PRIORITIES.map((t) => [t[0], t[1]]));
  return {
    from, to, total: db.prepare(`SELECT COUNT(*) AS n ${base}`).get(from, to).n,
    groups: [
      { title: 'By service', rows: group('s.name_en') }, { title: 'By section', rows: group('x.name') },
      { title: 'By client type', rows: group('v.client_type').map((r) => ({ ...r, label: typeName[r.label] || r.label })) },
      { title: 'By sex', rows: group("CASE v.sex WHEN '' THEN 'Not stated' ELSE v.sex END") },
      { title: 'By priority group', rows: group('v.priority').map((r) => ({ ...r, label: prioName[r.label] || 'Regular' })) },
      { title: 'By city or municipality', rows: group('v.municipality') }
    ]
  };
}

// ---------------------------------------------------------------- settings and staff
const EDITABLE = { office_name: 80, office_address: 200, office_contact: 120, office_hours: 120, windows: 600, prepared_by: 100, prepared_by_position: 100, noted_by: 100, noted_by_position: 100 };
function saveSettings(staff, b) {
  for (const [k, max] of Object.entries(EDITABLE)) if (typeof b[k] === 'string') {
    const v = k === 'windows' ? [...new Set(b[k].split(/\r?\n/).map((s) => text(s, 40)).filter(Boolean))].slice(0, 20).join('\n') : text(b[k], max);
    if ((k === 'windows' || k === 'office_name') && !v) bad(k === 'windows' ? 'Enter at least one window.' : 'Enter the office name.', k);
    db.prepare('UPDATE settings SET value = ? WHERE key = ?').run(v, k);
  }
  log(staff, 'Settings saved');
  return getSettings();
}
function renewKey(staff) {
  db.prepare("UPDATE settings SET value = ? WHERE key = 'office_key'").run(crypto.randomBytes(6).toString('hex'));
  log(staff, 'Office QR code replaced');
  return { ok: true };
}
function saveSection(staff, id, b) {
  const name = text(b.name, 80) || bad('Enter the section name.', 'name');
  const prefix = text(b.prefix, 3).toUpperCase();
  if (!/^[A-Z]{1,3}$/.test(prefix)) bad('Use 1 to 3 letters for the number prefix.', 'prefix');
  if (db.prepare('SELECT 1 FROM sections WHERE (name = ? COLLATE NOCASE OR prefix = ?) AND id <> ?').get(name, prefix, id || 0)) bad('Another section already uses that name or prefix.', 'prefix');
  if (id) db.prepare('UPDATE sections SET name = ?, prefix = ?, active = ? WHERE id = ?').run(name, prefix, b.active === false ? 0 : 1, id);
  else db.prepare('INSERT INTO sections (name, prefix) VALUES (?, ?)').run(name, prefix);
  log(staff, 'Section saved', name);
  return sections(true);
}
function saveService(staff, id, b) {
  const en = text(b.name_en, 120) || bad('Enter the service name in English.', 'name_en'), tl = text(b.name_tl, 120) || en;
  const sec = db.prepare('SELECT id FROM sections WHERE id = ?').get(Number(b.section_id) || 0) || bad('Choose the section.', 'section_id');
  const days = b.target_days === '' || b.target_days == null ? null : Number(b.target_days);
  if (days !== null && !(Number.isInteger(days) && days >= 1 && days <= 365)) bad('Enter working days from 1 to 365, or leave it blank.', 'target_days');
  const v = [sec.id, en, tl, text(b.requirements, 1500), days, b.requestable === false ? 0 : 1, b.active === false ? 0 : 1];
  if (id) db.prepare('UPDATE services SET section_id=?, name_en=?, name_tl=?, requirements=?, target_days=?, requestable=?, active=? WHERE id=?').run(...v, id);
  else db.prepare('INSERT INTO services (section_id, name_en, name_tl, requirements, target_days, requestable, active, sort) VALUES (?,?,?,?,?,?,?, (SELECT COALESCE(MAX(sort),0)+1 FROM services))').run(...v);
  log(staff, 'Service saved', en);
  return services(true);
}
const listStaff = () => db.prepare('SELECT id, username, name, role, active, must_change FROM staff ORDER BY active DESC, name COLLATE NOCASE').all();
const checkPw = (pw, field = 'password') => (typeof pw === 'string' && pw.length >= 8 && pw.length <= 200 ? pw : bad('Use at least 8 characters.', field));
function saveStaff(actor, id, b) {
  const name = text(b.name, 80) || bad('Enter the full name.', 'name');
  const username = text(b.username, 40);
  if (!/^[A-Za-z0-9._-]{3,40}$/.test(username)) bad('Use 3 to 40 letters, numbers, dots or dashes.', 'username');
  if (db.prepare('SELECT 1 FROM staff WHERE username = ? AND id <> ?').get(username, id || 0)) bad('That username is already taken.', 'username');
  const role = oneOf(b.role, ['admin', 'staff'], 'staff'), active = b.active === false ? 0 : 1;
  if (id) {
    const others = db.prepare("SELECT COUNT(*) AS n FROM staff WHERE role = 'admin' AND active = 1 AND id <> ?").get(id).n;
    if (!others && (role !== 'admin' || !active)) bad('Keep at least one active administrator.', 'role');
    db.prepare('UPDATE staff SET name=?, username=?, role=?, active=? WHERE id=?').run(name, username, role, active, id);
    if (b.password) db.prepare('UPDATE staff SET password_hash = ?, must_change = ? WHERE id = ?').run(hashPassword(checkPw(b.password)), actor.id === id ? 0 : 1, id);
    if ((b.password && actor.id !== id) || !active) db.prepare('DELETE FROM sessions WHERE staff_id = ?').run(id);
  } else db.prepare('INSERT INTO staff (name, username, role, password_hash, must_change, created_at) VALUES (?,?,?,?,1,?)').run(name, username, role, hashPassword(checkPw(b.password)), now());
  log(actor, id ? 'Staff account updated' : 'Staff account added', username);
  return listStaff();
}
const needsSetup = () => !db.prepare('SELECT 1 FROM staff LIMIT 1').get();
function setup(b) {
  if (!needsSetup()) throw new HttpError(409, 'The administrator account already exists. Please sign in.');
  const name = text(b.name, 80) || bad('Enter your full name.', 'name'), username = text(b.username, 40);
  if (!/^[A-Za-z0-9._-]{3,40}$/.test(username)) bad('Use 3 to 40 letters, numbers, dots or dashes.', 'username');
  const r = db.prepare("INSERT INTO staff (name, username, role, password_hash, created_at) VALUES (?,?,'admin',?,?)").run(name, username, hashPassword(checkPw(b.password)), now());
  return db.prepare('SELECT * FROM staff WHERE id = ?').get(r.lastInsertRowid);
}
function changePassword(staff, b, keepHash) {
  if (!verifyPassword(text(b.current, 200), staff.password_hash)) bad('The current password is incorrect.', 'current');
  db.prepare('UPDATE staff SET password_hash = ?, must_change = 0 WHERE id = ?').run(hashPassword(checkPw(b.password)), staff.id);
  db.prepare('DELETE FROM sessions WHERE staff_id = ? AND token_hash <> ?').run(staff.id, keepHash);
  log(staff, 'Password changed');
  return { ok: true };
}

module.exports = {
  HttpError, text, range, log, getSettings, windows, sections, services, keyOk, cleanCode, prettyCode, statusName,
  addVisit, arrive, visitByCode, ticket, display, queueView, setStation, call, visitAction, editVisit, deleteVisit, listVisits, closeOldDays,
  addRequest, track, listRequests, requestDetail, updateRequest, deleteRequest, addFeedback, dashboard, clientSummary,
  saveSettings, renewKey, saveSection, saveService, listStaff, saveStaff, needsSetup, setup, changePassword
};
