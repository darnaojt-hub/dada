'use strict';
/** Excel reports: client logbook, requests, client summary and satisfaction (CSM). */
const S = require('./services');
const D = require('./defaults');
const csm = require('./csm');
const { now } = require('./db');
const TYPE = Object.fromEntries(D.CLIENT_TYPES.map((t) => [t[0], t[1]])), PRIO = Object.fromEntries(D.PRIORITIES.map((t) => [t[0], t[1]]));
const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = (s) => (s ? `${M[+s.slice(5, 7) - 1]} ${+s.slice(8, 10)}, ${s.slice(0, 4)}` : '');
const time = (s) => { if (!s) return ''; const h = +s.slice(11, 13); return `${h % 12 || 12}:${s.slice(14, 16)} ${h < 12 ? 'AM' : 'PM'}`; };
const period = (f, t) => (f === t ? day(f) : `${day(f)} to ${day(t)}`);
const round = (x) => (x == null ? 'N/A' : Math.round(x * 10) / 10);
const VISIT = { registered: 'Registered', waiting: 'Waiting', serving: 'Being served', inside: 'In the office', done: 'Finished', no_show: 'No show', cancelled: 'Cancelled' };

function make(kind, q) {
  const [from, to] = S.range(q), p = period(from, to);
  if (kind === 'logbook') {
    const rows = S.listVisits({ ...q, from, to, arrived: '1' }).reverse();
    return { sheet: 'Client Logbook', title: 'CLIENT LOGBOOK', period: p, widths: [6, 18, 10, 26, 9, 22, 28, 15, 34, 26, 11, 11, 13], tables: [{
      head: ['No.', 'Date', 'Queue no.', 'Name of client', 'Sex', 'Client type', 'Address', 'Contact no.', 'Service or purpose', 'Section', 'Time in', 'Time out', 'Status'],
      rows: rows.map((v, i) => [i + 1, day(v.visit_date), v.number || '', v.name, v.sex, TYPE[v.client_type] + (v.priority ? ` (${PRIO[v.priority]})` : ''), [v.barangay, v.municipality].filter(Boolean).join(', '), v.contact, v.service + (v.purpose ? `: ${v.purpose}` : ''), v.section, time(v.time_in), time(v.time_out), VISIT[v.status]]) }] };
  }
  if (kind === 'requests') {
    const rows = S.listRequests({ ...q, from, to }).reverse();
    return { sheet: 'Client Requests', title: 'CLIENT REQUESTS', period: `Filed ${p}`, widths: [6, 20, 18, 26, 28, 15, 32, 44, 22, 18, 18], tables: [{
      head: ['No.', 'Tracking no.', 'Date filed', 'Name of client', 'Address', 'Contact no.', 'Service', 'Details', 'Status', 'Target date', 'Date closed'],
      rows: rows.map((r, i) => [i + 1, r.tracking, day(r.filed_at), r.name, [r.barangay, r.municipality].filter(Boolean).join(', '), r.contact, r.service, r.details, S.statusName(r.status) + (r.overdue ? ' (overdue)' : ''), day(r.due_date), day(r.closed_at)]) }] };
  }
  if (kind === 'summary') {
    const s = S.clientSummary({ from, to });
    return { sheet: 'Client Summary', title: 'SUMMARY OF CLIENTS SERVED', period: p, notes: [`Total clients: ${s.total}`], widths: [60, 14, 14],
      tables: s.groups.map((g) => ({ caption: g.title, head: [g.title.replace('By ', '').replace(/^./, (c) => c.toUpperCase()), 'Clients', 'Share'], align: ['', '', 'pct'], rows: g.rows.map((r) => [r.label || 'Not stated', r.n, round((r.n / s.total) * 100)]) })) };
  }
  if (kind === 'csm') {
    const s = csm.summary(from, to), c = (d) => [d.counts[5], d.counts[4], d.counts[3], d.counts[2], d.counts[1], d.counts[0]];
    return { sheet: 'CSM Report', title: 'CLIENT SATISFACTION MEASUREMENT REPORT', period: p, widths: [46, 11, 11, 11, 11, 11, 9, 11, 19],
      notes: [`Responses: ${s.responses}`, `Overall score: ${s.overall == null ? 'N/A' : round(s.overall) + '%'}${s.rating ? ` (${s.rating})` : ''}`],
      tables: [
        { caption: 'Service quality dimensions', head: ['Dimension', 'Strongly agree', 'Agree', 'Neither', 'Disagree', 'Strongly disagree', 'N/A', 'Score', 'Rating'], align: ['', '', '', '', '', '', '', 'pct', ''], rows: s.dims.map((d, i) => [`SQD${i} ${d.name}`, ...c(d), round(d.pct), d.rating]) },
        ...s.cc.map((q2) => ({ caption: `${q2.key.toUpperCase()}. ${q2.en}`, head: ['Answer', 'Responses', 'Share'], align: ['', '', 'pct'], rows: q2.options.map((o) => [o.en, o.n, s.responses ? round((o.n / s.responses) * 100) : 0]) })),
        { caption: 'Score by service', head: ['Service', 'Responses', 'Score'], align: ['', '', 'pct'], rows: s.services.map((x) => [x.service, x.n, round(x.pct)]) },
        { caption: 'Respondents', head: ['Group', 'Responses', 'Share'], align: ['', '', 'pct'], rows: [['Citizen', s.clients.citizen], ['Business', s.clients.business], ['Government', s.clients.government], ['Male', s.sex.Male], ['Female', s.sex.Female], ['Sex not stated', s.sex['']]].map(([a, n]) => [a, n, s.responses ? round((n / s.responses) * 100) : 0]) }
      ] };
  }
  throw new S.HttpError(404, 'Unknown report.');
}
const fileName = (kind, q) => { const [f, t] = S.range(q); return `DAR-${{ logbook: 'Client-Logbook', requests: 'Client-Requests', summary: 'Client-Summary', csm: 'CSM-Report' }[kind]}-${f}${f === t ? '' : '-to-' + t}.xlsx`; };
module.exports = { make, fileName, generated: now };
