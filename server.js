'use strict';
/** DAR Batangas Client Services. Node 22+ web server without packages: client pages, staff pages and a JSON API. */
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, now, today, verifyPassword } = require('./lib/db');
const S = require('./lib/services');
const D = require('./lib/defaults');
const csm = require('./lib/csm');
const xlsx = require('./lib/xlsx');
const reports = require('./lib/reports');
const qrcode = require('./lib/qrcode-generator');

const PORT = Number(process.env.PORT) || 3000;
const COOKIE = 'dar_cs';
const SESSION_MS = 10 * 60 * 60 * 1000;
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };

// ---------------------------------------------------------------- helpers
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const isHttps = (req) => req.headers['x-forwarded-proto'] === 'https';
// Railway puts the visitor's address in X-Real-IP; a direct connection uses the socket address.
const ipOf = (req) => String((process.env.RAILWAY_ENVIRONMENT_ID && req.headers['x-real-ip']) || req.socket.remoteAddress || '');
function baseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  const host = /^[A-Za-z0-9.\-:[\]]+$/.test(req.headers.host || '') ? req.headers.host : `localhost:${PORT}`;
  return `${isHttps(req) ? 'https' : 'http'}://${host}`;
}
function cookies(req) {
  const o = {};
  for (const p of (req.headers.cookie || '').split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = p.slice(i + 1).trim(); }
  return o;
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 64 * 1024) { reject(new S.HttpError(413, 'That is too long to send.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (!chunks.length) return resolve({}); try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : {}); } catch { reject(new S.HttpError(400, 'The form could not be read. Please try again.')); } });
    req.on('error', reject);
  });
}
function qrSvg(data) {
  const q = qrcode(0, 'M'); q.addData(data); q.make();
  const n = q.getModuleCount(), m = 4; let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + m * 2} ${n + m * 2}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + m * 2}v${n + m * 2}H0z"/><path d="${d}"/></svg>`;
}

// ---------------------------------------------------------------- rate limits (memory only)
const hits = new Map();
/** Clients inside the office share one internet address, so the limits are generous. */
function limit(key, max, ms) {
  const t = Date.now(), h = hits.get(key);
  if (!h || h.until < t) { hits.set(key, { n: 1, until: t + ms }); return; }
  if (++h.n > max) throw new S.HttpError(429, 'Too many tries. Please wait a few minutes, then try again.');
}
const MIN10 = 10 * 60 * 1000;
setInterval(() => { const t = Date.now(); for (const [k, h] of hits) if (h.until < t) hits.delete(k); }, 60000).unref();

// ---------------------------------------------------------------- sessions
function session(req) {
  const tok = cookies(req)[COOKIE];
  if (!tok || !/^[a-f0-9]{64}$/.test(tok)) return null;
  const hash = sha(tok);
  const r = db.prepare('SELECT t.*, e.expires_at FROM sessions e JOIN staff t ON t.id = e.staff_id WHERE e.token_hash = ? AND t.active = 1').get(hash);
  if (!r || r.expires_at < Date.now()) return null;
  if (r.expires_at - Date.now() < SESSION_MS - 60000) db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(Date.now() + SESSION_MS, hash);
  return { ...r, hash };
}
const setCookie = (req, tok, age) => ({ 'Set-Cookie': `${COOKIE}=${tok}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${isHttps(req) ? '; Secure' : ''}` });
function startSession(req, staff) {
  const tok = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token_hash, staff_id, expires_at) VALUES (?,?,?)').run(sha(tok), staff.id, Date.now() + SESSION_MS);
  return setCookie(req, tok, SESSION_MS / 1000);
}
const me = (s) => ({ id: s.id, name: s.name, username: s.username, role: s.role, must_change: !!s.must_change, window: s.window, sections: JSON.parse(s.sections) });

// ---------------------------------------------------------------- routes: who = public | staff | admin
const routes = [];
const on = (who, method, pattern, fn) => routes.push({ who, method, re: new RegExp(`^/api/${pattern}$`), fn });
const reply = (body, headers) => ({ __r: 1, body, headers });
const file = (data, type, name) => ({ __f: 1, data, type, name });
const ID = '(\\d{1,12})', CODE = '([A-Za-z0-9-]{4,20})';

// ---- client side
on('public', 'GET', 'config', () => {
  const s = S.getSettings();
  return {
    office: { name: s.office_name, address: s.office_address, contact: s.office_contact, hours: s.office_hours }, today: today(),
    services: S.services().map((x) => ({ id: x.id, en: x.name_en, tl: x.name_tl, section: x.section, requirements: x.requirements, days: x.target_days, requestable: !!x.requestable })),
    client_types: D.CLIENT_TYPES, priorities: D.PRIORITIES, municipalities: D.MUNICIPALITIES, statuses: D.REQUEST_STATUSES,
    csm: { cc: csm.CC, sqd: csm.SQD, scale: csm.SCALE, clients: csm.CSM_CLIENT, regions: csm.REGIONS }
  };
});
on('public', 'POST', 'checkin', (c) => {
  limit('in:' + c.ip, 80, MIN10);
  const here = S.keyOk(c.body.key);
  const v = S.addVisit(c.body, { source: here ? (c.body.kiosk === true ? 'kiosk' : 'phone') : 'online', mode: here ? 'queue' : 'register' });
  return S.ticket(v);
});
on('public', 'POST', 'arrive', (c) => {
  limit('arr:' + c.ip, 60, MIN10);
  if (!S.keyOk(c.body.key)) throw new S.HttpError(403, 'Scan the QR code at the DAR office entrance to get your number.');
  const v = S.visitByCode(c.body.code);
  if (['cancelled', 'no_show', 'done'].includes(v.status)) throw new S.HttpError(409, 'This registration is already closed. Please get a new number.');
  return S.ticket(S.arrive(v));
});
on('public', 'GET', `ticket/${CODE}`, (c) => { limit('t:' + c.ip, 4000, MIN10); return S.ticket(S.visitByCode(c.m[1])); });
on('public', 'GET', `ticket/${CODE}/qr`, (c) => file(qrSvg(`${baseUrl(c.req)}/t/${S.cleanCode(c.m[1])}`), 'image/svg+xml'));
on('public', 'POST', 'requests', (c) => {
  limit('rq:' + c.ip, 40, MIN10);
  const r = S.addRequest(c.body, { source: S.keyOk(c.body.key) ? (c.body.kiosk === true ? 'kiosk' : 'phone') : 'online' });
  return S.track(r.code);
});
on('public', 'POST', 'track', (c) => { limit('tr:' + c.ip, 60, MIN10); return S.track(c.body.code); });
on('public', 'POST', 'feedback', (c) => { limit('fb:' + c.ip, 60, MIN10); return S.addFeedback(c.body, S.keyOk(c.body.key) || c.body.visit_code ? 'Onsite' : 'Online'); });
on('public', 'GET', 'display', () => ({ ...S.display(), office: S.getSettings().office_name, hours: S.getSettings().office_hours, windows: S.windows() }));

// ---- sign in
on('public', 'GET', 'me', (c) => (c.staff ? { staff: me(c.staff) } : { staff: null, setup: S.needsSetup() }));
on('public', 'POST', 'setup', (c) => { limit('su:' + c.ip, 20, MIN10); const s = S.setup(c.body); return reply({ ok: true }, startSession(c.req, s)); });
const DUMMY = 'scrypt$00$' + '00'.repeat(64);
on('public', 'POST', 'login', (c) => {
  const user = S.text(c.body.username, 40), pw = typeof c.body.password === 'string' ? c.body.password.slice(0, 200) : '';
  const s = db.prepare('SELECT * FROM staff WHERE username = ? AND active = 1').get(user), key = `li:${c.ip}:${user.toLowerCase()}`;
  limit(key, 8, MIN10); limit('li:' + c.ip, 60, MIN10);
  if (!verifyPassword(pw, s ? s.password_hash : DUMMY) || !s) throw new S.HttpError(401, 'Incorrect username or password.');
  hits.delete(key); S.log(s, 'Signed in');
  return reply({ staff: me(s) }, startSession(c.req, s));
});
on('public', 'POST', 'logout', (c) => { if (c.staff) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(c.staff.hash); return reply({ ok: true }, setCookie(c.req, '', 0)); });
on('staff', 'POST', 'password', (c) => S.changePassword(c.staff, c.body, c.staff.hash));

// ---- staff
on('staff', 'GET', 'lists', () => ({ sections: S.sections(), services: S.services().map((x) => ({ id: x.id, name: x.name_en, section_id: x.section_id, requestable: !!x.requestable })), windows: S.windows(), staff: S.listStaff().filter((s) => s.active).map((s) => ({ id: s.id, name: s.name })), client_types: D.CLIENT_TYPES, priorities: D.PRIORITIES, municipalities: D.MUNICIPALITIES, statuses: D.REQUEST_STATUSES, today: today() }));
on('staff', 'GET', 'dashboard', () => S.dashboard());
on('staff', 'GET', 'queue', (c) => S.queueView(c.staff));
on('staff', 'PUT', 'station', (c) => S.setStation(c.staff, c.body));
on('staff', 'POST', 'queue/next', (c) => S.call(c.staff));
on('staff', 'GET', 'visits', (c) => ({ visits: S.listVisits(c.query) }));
on('staff', 'POST', 'visits', (c) => S.addVisit(c.body, { source: 'staff', mode: c.body.queue === false ? 'log' : 'queue', staff: c.staff }));
on('staff', 'PUT', `visits/${ID}`, (c) => S.editVisit(c.staff, Number(c.m[1]), c.body));
on('admin', 'DELETE', `visits/${ID}`, (c) => S.deleteVisit(c.staff, Number(c.m[1])));
on('staff', 'POST', `visits/${ID}/([a-z_]+)`, (c) => S.visitAction(c.staff, Number(c.m[1]), c.m[2], c.body));
on('staff', 'GET', 'requests', (c) => ({ requests: S.listRequests(c.query) }));
on('staff', 'POST', 'staff-requests', (c) => S.requestDetail(S.addRequest(c.body, { source: 'staff', staff: c.staff }).id));
on('staff', 'GET', `requests/${ID}`, (c) => S.requestDetail(Number(c.m[1])));
on('staff', 'POST', `requests/${ID}`, (c) => S.updateRequest(c.staff, Number(c.m[1]), c.body));
on('admin', 'DELETE', `requests/${ID}`, (c) => S.deleteRequest(c.staff, Number(c.m[1])));
on('staff', 'GET', 'summary', (c) => S.clientSummary(c.query));
on('admin', 'GET', 'csm', (c) => csm.summary(...S.range(c.query)));
on('staff', 'GET', 'reports/(logbook|requests|summary)', (c) => excel(c));
on('admin', 'GET', 'reports/(csm)', (c) => excel(c));
function excel(c) {
  const data = xlsx.build(reports.make(c.m[1], c.query), S.getSettings());
  S.log(c.staff, 'Report downloaded', reports.fileName(c.m[1], c.query));
  return file(data, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', reports.fileName(c.m[1], c.query));
}
const LINKS = { checkin: (k) => `/checkin?k=${k}`, feedback: () => '/feedback', track: () => '/track', kiosk: (k) => `/kiosk?k=${k}`, home: () => '/' };
on('staff', 'GET', 'links', (c) => { const k = S.getSettings().office_key, b = baseUrl(c.req); return Object.fromEntries([...Object.entries(LINKS).map(([n, f]) => [n, b + f(k)]), ['display', b + '/display']]); });
on('staff', 'GET', 'qr/(checkin|feedback|track|home)', (c) => file(qrSvg(baseUrl(c.req) + LINKS[c.m[1]](S.getSettings().office_key)), 'image/svg+xml'));

// ---- administrator
on('admin', 'GET', 'settings', () => ({ settings: { ...S.getSettings(), office_key: undefined, reset_mark: undefined }, sections: S.sections(true), services: S.services(true), staff: S.listStaff() }));
on('admin', 'PUT', 'settings', (c) => { S.saveSettings(c.staff, c.body); return { ok: true }; });
on('admin', 'POST', 'office-key', (c) => S.renewKey(c.staff));
on('admin', 'POST', `sections(?:/${ID})?`, (c) => S.saveSection(c.staff, Number(c.m[1]) || 0, c.body));
on('admin', 'POST', `services(?:/${ID})?`, (c) => S.saveService(c.staff, Number(c.m[1]) || 0, c.body));
on('admin', 'POST', `staff(?:/${ID})?`, (c) => S.saveStaff(c.staff, Number(c.m[1]) || 0, c.body));
on('admin', 'GET', 'activity', () => ({ activity: db.prepare('SELECT * FROM activity ORDER BY id DESC LIMIT 300').all() }));
on('admin', 'GET', 'backup', (c) => {
  const tmp = path.join(os.tmpdir(), `dar-backup-${crypto.randomUUID()}.db`);
  db.prepare('VACUUM INTO ?').run(tmp);
  const data = fs.readFileSync(tmp); fs.unlinkSync(tmp);
  S.log(c.staff, 'Backup downloaded');
  return file(data, 'application/octet-stream', `DAR-Clients-backup-${today()}.db`);
});

// ---------------------------------------------------------------- server
const PAGES = [[/^\/staff\/?$/, 'staff.html'], [/^\/display\/?$/, 'display.html'], [/^\/(|checkin|request|track|feedback|kiosk|t\/[A-Za-z0-9-]{4,20})\/?$/, 'index.html']];
function headers(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
}
const json = (res, status, obj, h = {}) => { res.writeHead(status, { 'Content-Type': MIME['.json'] + '; charset=utf-8', 'Cache-Control': 'no-store', ...h }); res.end(JSON.stringify(obj)); };
function sendFile(req, res, f) {
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Page not found.'); }
    const tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`, font = f.endsWith('.woff2');
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, { ETag: tag }); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Content-Length': st.size, ETag: tag, 'Cache-Control': font ? 'public, max-age=2592000' : 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(f).pipe(res);
  });
}
const server = http.createServer(async (req, res) => {
  headers(res);
  let url; try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
  const p = url.pathname;
  try {
    if (p === '/healthz') { db.prepare('SELECT 1').get(); return json(res, 200, { ok: true }); }
    if (p.startsWith('/api/')) {
      for (const r of routes) {
        const m = r.method === req.method && r.re.exec(p);
        if (!m) continue;
        const staff = session(req);
        if (r.who !== 'public' && !staff) throw new S.HttpError(401, 'Please sign in again.');
        if (r.who === 'admin' && staff.role !== 'admin') throw new S.HttpError(403, 'Only an administrator can do this.');
        if (r.who !== 'public' && staff.must_change && p !== '/api/password') throw new S.HttpError(403, 'Change your temporary password first.');
        const body = ['POST', 'PUT', 'DELETE'].includes(req.method) ? await readBody(req) : {};
        const out = await r.fn({ req, m, staff, body, ip: ipOf(req), query: Object.fromEntries(url.searchParams) });
        if (out && out.__f) { res.writeHead(200, { 'Content-Type': out.type, 'Cache-Control': 'no-store', ...(out.name ? { 'Content-Disposition': `attachment; filename="${out.name}"` } : {}) }); return res.end(out.data); }
        return out && out.__r ? json(res, 200, out.body, out.headers) : json(res, 200, out);
      }
      throw new S.HttpError(404, 'Not found.');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    const page = PAGES.find(([re]) => re.test(p));
    if (page) return sendFile(req, res, path.join(PUBLIC, page[1]));
    const f = path.normalize(path.join(PUBLIC, decodeURIComponent(p)));
    if (!f.startsWith(PUBLIC + path.sep)) { res.writeHead(404); return res.end(); }
    sendFile(req, res, f);
  } catch (e) {
    if (e instanceof S.HttpError) return json(res, e.status, { error: e.message, field: e.field });
    if (e instanceof URIError) { res.writeHead(400); return res.end(); }
    console.error(now(), req.method, p, e);
    json(res, 500, { error: 'Something went wrong on the server. Please try again.' });
  }
});
S.closeOldDays();
setInterval(() => { try { S.closeOldDays(); db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()); } catch (e) { console.error(e); } }, MIN10).unref();
server.listen(PORT, '0.0.0.0', () => console.log(`DAR Batangas Client Services is running on port ${server.address().port}`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => { db.close(); process.exit(0); }) && setTimeout(() => process.exit(0), 3000).unref());
module.exports = server;
