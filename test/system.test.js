'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
process.env.DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dar-')), 't.db');
process.env.PORT = String(20000 + Math.floor(Math.random() * 20000));
const server = require('../server');
const { db, addWorkingDays, today } = require('../lib/db');
const base = `http://localhost:${process.env.PORT}`;
const KEY = db.prepare("SELECT value FROM settings WHERE key = 'office_key'").get().value;
const jar = {};
async function api(who, method, url, body) {
  const r = await fetch(base + '/api/' + url, { method, headers: { 'Content-Type': 'application/json', ...(jar[who] ? { Cookie: jar[who] } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const c = r.headers.get('set-cookie'); if (c && who) jar[who] = c.split(';')[0];
  const type = r.headers.get('content-type') || '';
  return { status: r.status, body: type.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const client = (x = {}) => ({ name: 'Test Client', sex: 'Female', client_type: 'arb', municipality: 'Lipa City', barangay: 'Sabang', contact: '0917 123 4567', service_id: 3, consent: true, ...x });
test.after(() => { server.close(); });

test('setup works once and protects staff pages', async () => {
  assert.equal((await api('', 'GET', 'queue')).status, 401);
  assert.equal((await api('', 'GET', 'me')).body.setup, true);
  assert.equal((await api('x', 'POST', 'setup', { name: 'A', username: 'admin', password: 'short' })).status, 400);
  assert.equal((await api('admin', 'POST', 'setup', { name: 'Admin One', username: 'admin', password: 'longenough1' })).status, 200);
  assert.equal((await api('x', 'POST', 'setup', { name: 'B', username: 'b-user', password: 'longenough1' })).status, 409);
  assert.equal((await api('x', 'POST', 'login', { username: 'admin', password: 'wrongwrong' })).status, 401);
});
test('staff accounts: temporary password must be changed, no admin access', async () => {
  for (const u of ['ana', 'ben']) {
    assert.equal((await api('admin', 'POST', 'staff', { name: u, username: u, role: 'staff', password: 'temporary1' })).status, 200);
    assert.equal((await api(u, 'POST', 'login', { username: u, password: 'temporary1' })).status, 200);
    assert.equal((await api(u, 'GET', 'queue')).status, 403);
    assert.equal((await api(u, 'POST', 'password', { current: 'temporary1', password: 'mynewpass1' })).status, 200);
    assert.equal((await api(u, 'GET', 'queue')).status, 200);
    assert.equal((await api(u, 'GET', 'settings')).status, 403);
    assert.equal((await api(u, 'GET', 'csm')).status, 403);
  }
  const me = (await api('admin', 'GET', 'me')).body.staff;
  assert.equal((await api('admin', 'POST', `staff/${me.id}`, { name: 'Admin One', username: 'admin', role: 'staff' })).status, 400);
});
test('queue: numbers, priority first, no double call, transfer, finish', async () => {
  const a = (await api('', 'POST', 'checkin', client({ key: KEY, nonce: 'nonce-aaaa1' }))).body;
  const again = (await api('', 'POST', 'checkin', client({ key: KEY, nonce: 'nonce-aaaa1' }))).body;
  assert.equal(a.number, 'L-001'); assert.equal(again.code, a.code);
  const b = (await api('', 'POST', 'checkin', client({ key: KEY, priority: 'senior', kiosk: true }))).body;
  assert.equal(b.number, 'L-002'); assert.equal(b.ahead, 0);
  assert.equal((await api('', 'GET', `ticket/${a.code}`)).body.ahead, 1);
  assert.equal((await api('ana', 'POST', 'queue/next')).status, 400);
  const secs = (await api('ana', 'GET', 'lists')).body.sections, L = secs.find((s) => s.prefix === 'L').id, T = secs.find((s) => s.prefix === 'T').id;
  await api('ana', 'PUT', 'station', { window: 'Window 1', sections: [L] });
  await api('ben', 'PUT', 'station', { window: 'Window 2', sections: [L, T] });
  const [x, y] = await Promise.all([api('ana', 'POST', 'queue/next'), api('ben', 'POST', 'queue/next')]);
  assert.deepEqual([x.body.number, y.body.number].sort(), ['L-001', 'L-002']);
  assert.equal((await api('ana', 'POST', 'queue/next')).status, 409);
  assert.equal((await api('', 'GET', 'display')).body.serving.length, 2);
  assert.equal((await api('ana', 'POST', `visits/${x.body.id}/recall`)).body.call_count, 2);
  assert.equal((await api('ana', 'POST', `visits/${x.body.id}/done`)).body.status, 'done');
  assert.equal((await api('ben', 'POST', `visits/${y.body.id}/transfer`, { section_id: T })).body.status, 'waiting');
  assert.equal((await api('ben', 'POST', 'queue/next')).body.id, y.body.id);
  assert.equal((await api('ben', 'POST', `visits/${y.body.id}/no_show`)).body.status, 'no_show');
  assert.equal((await api('ben', 'POST', `visits/${y.body.id}/call`)).body.status, 'serving');
  assert.equal((await api('ben', 'POST', `visits/${y.body.id}/done`)).status, 200);
  assert.equal((await api('ana', 'POST', 'queue/next')).status, 404);
});
test('home registration needs the office QR code to become a queue number', async () => {
  const day = addWorkingDays(today(), 1);
  const r = (await api('', 'POST', 'checkin', client({ visit_date: day }))).body;
  assert.equal(r.status, 'registered'); assert.equal(r.number, null);
  assert.equal((await api('', 'POST', 'checkin', client({ visit_date: '2020-01-06' }))).status, 400);
  assert.equal((await api('', 'POST', 'checkin', client({ visit_date: day, consent: false }))).status, 400);
  assert.equal((await api('', 'POST', 'arrive', { code: r.code })).status, 403);
  const t = (await api('', 'POST', 'arrive', { code: r.code.toLowerCase(), key: KEY })).body;
  assert.equal(t.status, 'waiting'); assert.match(t.number, /^L-00\d$/); assert.equal(t.visit_date, today());
});
test('requests: filing, tracking without personal data, notes, target dates', async () => {
  const sv = (await api('admin', 'GET', 'settings')).body.services.find((s) => s.id === 3);
  assert.equal((await api('admin', 'POST', 'services/3', { ...sv, target_days: 3, requestable: true, active: true })).status, 200);
  assert.equal((await api('', 'POST', 'requests', client({ details: 'x' }))).status, 400);
  const r = await api('', 'POST', 'requests', client({ name: 'Juana Reyes', details: 'Title no. T-1234, Lipa City' }));
  assert.equal(r.status, 200); assert.match(r.body.code, /^DAR-[A-Z0-9]{5}-[A-Z0-9]{5}$/);
  assert.equal(r.body.due_date, addWorkingDays(today(), 3)); assert.equal(r.body.initials, 'J. R.');
  assert.ok(!JSON.stringify(r.body).includes('Reyes') && !JSON.stringify(r.body).includes('0917'));
  const id = (await api('ana', 'GET', 'requests?q=' + r.body.code)).body.requests[0].id;
  assert.equal((await api('ana', 'POST', `requests/${id}`, { status: 'needs', note: '' })).status, 400);
  await api('ana', 'POST', `requests/${id}`, { status: 'processing', note: 'Secret staff note', internal: true, due_date: r.body.due_date });
  await api('ana', 'POST', `requests/${id}`, { status: 'needs', note: 'Bring a valid ID.', due_date: r.body.due_date });
  const t = (await api('', 'POST', 'track', { code: r.body.code.toLowerCase().replace(/-/g, ' ') })).body;
  assert.equal(t.status, 'needs'); assert.equal(t.events[0].note, 'Bring a valid ID.'); assert.ok(!JSON.stringify(t).includes('Secret'));
  assert.equal((await api('', 'POST', 'track', { code: 'DAR-AAAAA-AAAAA' })).status, 404);
  db.prepare("UPDATE requests SET due_date = '2020-01-01' WHERE id = ?").run(id);
  assert.equal((await api('ana', 'GET', 'requests?status=overdue')).body.requests.length, 1);
  assert.equal((await api('ana', 'DELETE', `requests/${id}`)).status, 403);
});
test('feedback: ARTA scoring ignores N/A, one answer per visit', async () => {
  const ans = (v, x = {}) => ({ service_id: 3, client_type: 'citizen', sex: 'Male', age: 60, cc1: 1, cc2: 1, cc3: 1, ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => ['sqd' + i, v])), ...x });
  const visit = db.prepare("SELECT code FROM visits WHERE status = 'done' LIMIT 1").get().code;
  assert.equal((await api('', 'POST', 'feedback', ans(5, { visit_code: visit, sqd5: 0 }))).status, 200);
  assert.equal((await api('', 'POST', 'feedback', ans(5, { visit_code: visit }))).status, 409);
  assert.equal((await api('', 'POST', 'feedback', ans(2, { suggestion: 'More chairs please' }))).status, 200);
  assert.equal((await api('', 'POST', 'feedback', { ...ans(4), sqd3: undefined })).body.field, 'sqd3');
  const s = (await api('admin', 'GET', 'csm')).body;
  assert.equal(s.responses, 2); assert.equal(Math.round(s.overall * 100) / 100, 46.67); assert.equal(s.rating, 'Poor'); // 7 of 15
  assert.equal(s.dims[5].pct, 0);
});
test('reports, logbook, backup and office key', async () => {
  for (const k of ['logbook', 'requests', 'summary', 'csm']) { const r = await api('admin', 'GET', `reports/${k}`); assert.equal(r.status, 200); assert.equal(r.body.subarray(0, 2).toString(), 'PK'); fs.writeFileSync(path.join(path.dirname(process.env.DB_PATH), k + '.xlsx'), r.body); }
  assert.equal((await api('ana', 'GET', 'reports/csm')).status, 403);
  assert.equal((await api('admin', 'GET', 'backup')).body.subarray(0, 15).toString(), 'SQLite format 3');
  const log = (await api('ana', 'POST', 'visits', client({ queue: false, consent: undefined }))).body;
  assert.equal(log.status, 'inside'); assert.equal(log.number, null);
  await api('admin', 'POST', 'office-key');
  assert.equal((await api('', 'POST', 'checkin', client({ key: KEY }))).status, 400); // old QR no longer gives numbers
});
test('old days are closed', () => {
  db.prepare("UPDATE visits SET visit_date = '2020-01-06', status = 'waiting', number = 'Z-1' WHERE id = 1").run();
  require('../lib/services').closeOldDays();
  assert.equal(db.prepare('SELECT status FROM visits WHERE id = 1').get().status, 'no_show');
});
test('pages load and files outside public are not served', async () => {
  assert.equal((await fetch(base + '/healthz')).status, 200);
  for (const p of ['/../server.js', '/%2e%2e/server.js', '/..%2fserver.js', '/lib/db.js']) assert.equal((await fetch(base + p)).status, 404);
});
