'use strict';
/* Staff pages: queue desk, logbook, requests, reports, satisfaction, QR codes and settings. */
(function () {
  var root = document.getElementById('root'), me = null, lists = null, timer = null, page = null, badge = { waiting: 0, open: 0 };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function api(method, url, body) {
    return fetch('/api/' + url, { method: method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .catch(function () { throw { message: 'No connection to the server. Check the internet, then try again.' }; })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (r.status === 401 && me) { me = null; boot(); } if (!r.ok) throw { message: j.error || 'Something went wrong.', field: j.field, status: r.status }; return j; }); });
  }
  var MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function day(s) { return s ? MO[+s.slice(5, 7) - 1] + ' ' + (+s.slice(8, 10)) + ', ' + s.slice(0, 4) : ''; }
  function time(s) { if (!s) return ''; var h = +s.slice(11, 13); return (h % 12 || 12) + ':' + s.slice(14, 16) + (h < 12 ? ' AM' : ' PM'); }
  function toast(t, bad) { var d = document.createElement('div'); d.className = 'toast' + (bad ? ' bad' : ''); d.setAttribute('role', bad ? 'alert' : 'status'); d.textContent = t; var old = document.querySelector('.toast'); if (old) old.remove(); (document.querySelector('dialog[open]') || document.body).appendChild(d); setTimeout(function () { d.remove(); }, bad ? 6000 : 3000); }
  function fail(e) { toast(e.message || String(e), true); }
  function nm(list, k) { var x = list.filter(function (o) { return o[0] === k; })[0]; return x ? x[1] : k; }
  function addr(v) { return [v.barangay, v.municipality].filter(Boolean).join(', '); }
  var VS = { registered: ['Registered', 'go'], waiting: ['Waiting', 'warn'], serving: ['Being served', 'gold'], inside: ['In the office', 'go'], done: ['Finished', 'ok'], no_show: ['No show', ''], cancelled: ['Cancelled', ''] };
  var RS = { received: 'go', processing: 'go', needs: 'warn', ready: 'gold', released: 'ok', declined: 'bad', cancelled: '' };
  function vtag(s) { return '<span class="tag ' + VS[s][1] + '">' + VS[s][0] + '</span>'; }
  function rtag(r) { return '<span class="tag ' + RS[r.status] + '">' + esc(nm(lists.statuses, r.status)) + '</span>' + (r.overdue ? ' <span class="tag bad">Overdue</span>' : ''); }
  function prio(v) { return v.priority ? ' <span class="tag gold">' + esc(nm(lists.priorities, v.priority)) + '</span>' : ''; }

  // ---------------------------------------------------------------- forms and dialogs
  function f(name, label, ctl, o) { o = o || {}; return '<div class="f ' + (o.cls || '') + '" data-f="' + name + '"><label for="i-' + name + '">' + label + (o.opt ? ' <span class="opt">(optional)</span>' : '') + '</label>' + ctl + (o.help ? '<p class="help">' + o.help + '</p>' : '') + '</div>'; }
  function inp(name, v, at) { return '<input class="in" id="i-' + name + '" name="' + name + '" value="' + esc(v) + '" ' + (at || 'maxlength="200"') + '>'; }
  function area(name, v, at) { return '<textarea class="in" id="i-' + name + '" name="' + name + '" ' + (at || '') + '>' + esc(v) + '</textarea>'; }
  function sel(name, opts, v, ph) { return '<select class="in" id="i-' + name + '" name="' + name + '">' + (ph != null ? '<option value="">' + ph + '</option>' : '') + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v == null ? '' : v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; }
  function ck(name, label, on) { return '<label class="ck"><input type="checkbox" name="' + name + '"' + (on ? ' checked' : '') + '><span>' + label + '</span></label>'; }
  function data(fm) { var o = {}; Array.prototype.forEach.call(fm.elements, function (x) { if (!x.name) return; if (x.type === 'checkbox') o[x.name] = x.checked; else if (x.type === 'radio') { if (x.checked) o[x.name] = x.value; } else o[x.name] = x.value; }); return o; }
  function wire(fm, send) {
    fm.noValidate = true; var n = (Date.now().toString(36) + Math.random().toString(36).slice(2) + 'xxxxxxxx').slice(0, 24);
    fm.addEventListener('submit', function (ev) {
      ev.preventDefault(); Array.prototype.forEach.call(fm.querySelectorAll('.err,.msg'), function (x) { x.remove(); }); Array.prototype.forEach.call(fm.querySelectorAll('.bad-f'), function (x) { x.classList.remove('bad-f'); });
      var b = fm.querySelector('button[type=submit]'), d = data(fm); d.nonce = n; b.disabled = true;
      send(d).then(function () { b.disabled = false; }, function (e) {
        b.disabled = false; var box = e.field && fm.querySelector('[data-f="' + e.field + '"]'), p = document.createElement('p'); p.textContent = e.message; p.setAttribute('role', 'alert'); p.className = box ? 'err' : 'msg';
        if (box) { box.classList.add('bad-f'); box.appendChild(p); var c = box.querySelector('.in'); if (c) c.focus(); } else { var t = fm.querySelector('.db') || fm; t.insertBefore(p, t.firstChild); p.scrollIntoView({ block: 'center' }); }
      });
    });
  }
  function dialog(title, body, foot, send, small) {
    var d = document.createElement('dialog'); if (small) d.className = 'sm';
    d.innerHTML = '<form><div class="dh"><h2>' + title + '</h2><button type="button" class="x" aria-label="Close">&times;</button></div><div class="db">' + body + '</div>' + (foot ? '<div class="df">' + foot + '</div>' : '') + '</form>';
    document.body.appendChild(d); var close = function () { d.close(); }; d.querySelector('.x').onclick = close; d.addEventListener('close', function () { d.remove(); });
    d.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) close(); });
    var fm = d.querySelector('form'); if (send) wire(fm, function (x) { return send(x, close); }); else fm.onsubmit = function (e) { e.preventDefault(); };
    d.showModal(); return { el: d, form: fm, close: close };
  }
  function confirmBox(title, text, btn, run) { dialog(title, '<p>' + text + '</p>', '<button type="button" class="btn line" data-close>Keep it</button><button type="submit" class="btn bad">' + btn + '</button>', function (d, close) { return run().then(close); }, true); }
  var SAVE = function (t) { return '<button type="button" class="btn line" data-close>Close</button><button type="submit" class="btn">' + t + '</button>'; };
  function personForm(v, o) {
    v = v || {}; o = o || {};
    return '<div class="g2">' + f('name', 'Full name', inp('name', v.name, 'maxlength="120" autocomplete="off"'), { cls: 'all' }) + f('client_type', 'Client type', sel('client_type', lists.client_types, v.client_type, 'Choose')) + (o.request ? '' : f('sex', 'Sex', sel('sex', [['Female', 'Female'], ['Male', 'Male']], v.sex, 'Choose'))) +
      f('municipality', 'City or municipality', sel('municipality', lists.municipalities.map(function (m) { return [m, m]; }), v.municipality, 'Choose')) + f('barangay', 'Barangay', inp('barangay', v.barangay, 'maxlength="80" autocomplete="off"'), { opt: 1 }) + f('contact', 'Mobile number', inp('contact', v.contact, 'type="tel" maxlength="40" autocomplete="off"'), { opt: !o.request }) +
      (o.request ? f('email', 'Email', inp('email', v.email, 'type="email" maxlength="120" autocomplete="off"'), { opt: 1 }) : '') + '</div>';
  }
  function svcSel(v, req) { return f('service_id', 'Service', sel('service_id', lists.services.filter(function (s) { return !req || s.requestable; }).map(function (s) { return [s.id, s.name]; }), v, 'Choose')); }

  // ---------------------------------------------------------------- shared actions
  function newVisit() {
    dialog('Add a client', svcSel() + f('purpose', 'Details of the visit', inp('purpose', '', 'maxlength="300"'), { opt: 1 }) + personForm() + f('priority', 'Priority group', sel('priority', lists.priorities, '', 'None')) + ck('queue', 'Give a queue number. Leave this off to write in the logbook only.', true), SAVE('Add client'), function (d, close) {
      return api('POST', 'visits', d).then(function (v) { close(); reload(); if (v.number) dialog('Queue number', '<p class="qn" style="font-size:90px;text-align:center">' + esc(v.number) + '</p><p style="text-align:center">' + esc(v.name) + '<br>' + esc(v.service) + '<br>' + esc(v.section) + '</p>', '<button type="button" class="btn" data-close>Done</button>', null, true); else toast('Added to the logbook'); });
    });
  }
  function newRequest(v) {
    v = v || {}; dialog('File a request', svcSel(v.service_id && lists.services.filter(function (s) { return s.id === v.service_id && s.requestable; }).length ? v.service_id : '', true) + f('details', 'Details', area('details', v.purpose, 'maxlength="1500"'), { help: 'Title or CLOA number, lot location, name of the owner.' }) + personForm(v, { request: 1 }), SAVE('File request'), function (d, close) {
      d.visit_code = v.code; return api('POST', 'staff-requests', d).then(function (r) { close(); reload(); dialog('Request filed', '<p>Give this tracking number to the client.</p><p class="qn" style="font-size:40px;margin:10px 0">' + esc(r.request.tracking) + '</p><p class="muted">' + esc(r.request.name) + ', ' + esc(r.request.service) + '</p>', '<button type="button" class="btn" data-close>Done</button>', null, true); });
    });
  }
  function act(id, a, body, msg) { return api('POST', 'visits/' + id + '/' + a, body).then(function (v) { if (msg) toast(msg); reload(); return v; }, function (e) { fail(e); reload(); }); }
  function transfer(v) { dialog('Send to another section', '<p style="margin-bottom:12px">' + esc(v.number) + ' ' + esc(v.name) + ' keeps the same number and waits for the new section.</p>' + f('section_id', 'Section', sel('section_id', lists.sections.filter(function (s) { return s.id !== v.section_id; }).map(function (s) { return [s.id, s.name]; }), '', 'Choose')), SAVE('Send client'), function (d, close) { return api('POST', 'visits/' + v.id + '/transfer', d).then(function () { close(); toast('Client sent'); reload(); }); }, true); }
  function editVisit(v) {
    var d = dialog('Logbook entry', '<dl class="kv"><dt>Queue number</dt><dd>' + esc(v.number || 'None') + ' ' + vtag(v.status) + '</dd><dt>Time</dt><dd>' + day(v.visit_date) + (v.time_in ? ', in ' + time(v.time_in) : '') + (v.time_out ? ', out ' + time(v.time_out) : '') + '</dd>' + (v.staff_name ? '<dt>Served by</dt><dd>' + esc(v.staff_name) + (v.window ? ', ' + esc(v.window) : '') + '</dd>' : '') + '</dl>' + svcSel(v.service_id) + f('purpose', 'Details of the visit', inp('purpose', v.purpose, 'maxlength="300"'), { opt: 1 }) + personForm(v) + f('remarks', 'Remarks', inp('remarks', v.remarks, 'maxlength="300"'), { opt: 1 }),
      (me.role === 'admin' ? '<button type="button" class="btn bad" id="del" style="margin-right:auto">Delete</button>' : '') + SAVE('Save changes'), function (x, close) { return api('PUT', 'visits/' + v.id, x).then(function () { close(); toast('Changes saved'); reload(); }); });
    var b = d.el.querySelector('#del'); if (b) b.onclick = function () { confirmBox('Delete this entry?', 'The record of ' + esc(v.name) + ' on ' + day(v.visit_date) + ' will be removed from the logbook. This cannot be undone.', 'Delete entry', function () { return api('DELETE', 'visits/' + v.id).then(function () { d.close(); toast('Entry deleted'); reload(); }); }); };
  }
  function openRequest(id) {
    api('GET', 'requests/' + id).then(function (x) {
      var r = x.request, d = dialog(esc(r.tracking), '<dl class="kv"><dt>Status</dt><dd>' + rtag(r) + '</dd><dt>Service</dt><dd>' + esc(r.service) + '</dd><dt>Client</dt><dd>' + esc(r.name) + ', ' + esc(nm(lists.client_types, r.client_type)) + '</dd><dt>Address</dt><dd>' + esc(addr(r)) + '</dd><dt>Contact</dt><dd>' + esc([r.contact, r.email].filter(Boolean).join(', ')) + '</dd><dt>Filed</dt><dd>' + day(r.filed_at) + ', ' + time(r.filed_at) + '</dd><dt>Details</dt><dd>' + esc(r.details) + '</dd></dl>' +
        '<div class="g2">' + f('status', 'Status', sel('status', lists.statuses, r.status)) + f('due_date', 'Target date', inp('due_date', r.due_date || '', 'type="date"'), { opt: 1 }) + f('assigned_to', 'Assigned to', sel('assigned_to', lists.staff.map(function (s) { return [s.id, s.name]; }), r.assigned_to, 'No one yet')) + '</div>' + f('note', 'Note', area('note', '', 'maxlength="600"'), { opt: 1, help: 'The client sees this note when they check the tracking number.' }) + ck('internal', 'Staff only. Do not show this note to the client.') +
        '<h3 style="margin-top:18px">History</h3><ul class="hist">' + x.events.map(function (e) { return '<li class="' + (e.internal ? 'int' : '') + '"><b>' + esc(nm(lists.statuses, e.status)) + '</b>' + (e.internal ? ' <span class="tag">Staff only</span>' : '') + '<div class="small muted">' + day(e.at) + ', ' + time(e.at) + (e.staff_name ? ', ' + esc(e.staff_name) : ', filed by the client') + '</div>' + (e.note ? '<p>' + esc(e.note) + '</p>' : '') + '</li>'; }).join('') + '</ul>',
        (me.role === 'admin' ? '<button type="button" class="btn bad" id="del" style="margin-right:auto">Delete</button>' : '') + SAVE('Save update'), function (b, close) { return api('POST', 'requests/' + id, b).then(function () { close(); toast('Request updated'); reload(); }); });
      var b = d.el.querySelector('#del'); if (b) b.onclick = function () { confirmBox('Delete this request?', esc(r.tracking) + ' and its history will be removed. The client can no longer track it. This cannot be undone.', 'Delete request', function () { return api('DELETE', 'requests/' + id).then(function () { d.close(); toast('Request deleted'); reload(); }); }); };
    }).catch(fail);
  }

  // ---------------------------------------------------------------- pages
  var P = {};
  function head(t, s, b) { return '<div class="ph"><div><h1>' + t + '</h1>' + (s ? '<p>' + s + '</p>' : '') + '</div>' + (b || '') + '</div>'; }
  function table(th, rows, empty, cls) { return rows.length ? '<div class="tablewrap"><table class="' + (cls || '') + '"><thead><tr>' + th.map(function (h) { return '<th' + (h[0] === '#' ? ' class="n"' : '') + '>' + h.replace('#', '') + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' : '<p class="empty">' + empty + '</p>'; }
  function refresh(url, draw, ms) { var last = ''; function go(force) { if (force !== true && document.querySelector('dialog[open]')) return Promise.resolve(); return api('GET', url).then(function (d) { var s = JSON.stringify(d); if (s === last) return; last = s; draw(d); }).catch(function (e) { if (me) fail(e); }); } timer = setInterval(go, ms); page.reload = function () { last = ''; return go(true); }; return go(); }

  P.home = function (m) {
    refresh('dashboard', function (d) {
      badge.waiting = d.waiting; badge.open = d.open_requests; nav();
      m.innerHTML = head('Today', day(lists.today), '<button class="btn" data-a="visit">Add a client</button><button class="btn line" data-a="req">File a request</button>') +
        '<div class="strip"><a href="#logbook"><b>' + d.clients_today + '</b><span>Clients today</span></a><a href="#queue"><b>' + d.waiting + '</b><span>Waiting now</span></a><div><b>' + (d.wait_minutes == null ? 'None' : Math.round(d.wait_minutes)) + '</b><span>Average wait, minutes</span></div><a href="#requests"><b>' + d.open_requests + '</b><span>Open requests</span></a><a href="#requests/overdue" class="' + (d.overdue ? 'alert' : '') + '"><b>' + d.overdue + '</b><span>Overdue requests</span></a>' + (me.role === 'admin' ? '<a href="#csm"><b>' + (d.csm.pct == null ? 'None' : Math.round(d.csm.pct) + '%') + '</b><span>Satisfaction this month' + (d.csm.responses ? ', ' + d.csm.responses + (d.csm.responses === 1 ? ' answer' : ' answers') : '') + '</span></a>' : '') + '</div>' +
        '<div class="cols"><section class="box"><header><h2>Requests due first</h2><a class="btn line sm" href="#requests">See all</a></header>' + table(['Request', 'Status', 'Target date'], d.recent_requests.map(function (r) { return '<tr class="click" data-req="' + r.id + '"><td><b>' + esc(r.name) + '</b><small>' + esc(r.service) + '</small></td><td>' + rtag(r) + '</td><td class="nowrap" data-l="Target">' + (day(r.due_date) || 'Not set') + '</td></tr>'; }), 'No open requests. New ones from clients will show here.', 'stack') + '</section>' +
        '<section class="box"><header><h2>Sections today</h2></header>' + table(['Section', '#Waiting', '#Serving', '#Finished'], d.by_section.map(function (s) { return '<tr><td>' + esc(s.name) + '</td><td class="n">' + (s.waiting || 0) + '</td><td class="n">' + (s.serving || 0) + '</td><td class="n">' + (s.done || 0) + '</td></tr>'; }), '') + '</section></div>';
    }, 10000);
  };

  P.queue = function (m) {
    refresh('queue', function (q) {
      badge.waiting = q.waiting.length; nav(); P.queue.data = q;
      var mine = q.serving.filter(function (v) { return v.window === q.window; })[0], my = q.waiting.filter(function (v) { return q.sections.indexOf(v.section_id) >= 0; }), all = {};
      ['waiting', 'serving', 'inside', 'registered', 'missed'].forEach(function (k) { q[k].forEach(function (v) { all[v.id] = v; }); }); P.queue.all = all;
      var names = lists.sections.filter(function (s) { return q.sections.indexOf(s.id) >= 0; }).map(function (s) { return s.name; });
      var desk = !q.window ? '<h2>Choose your window to start calling clients</h2><button class="btn gold nextbtn" data-a="station">Choose window</button>'
        : '<div class="bar"><span>' + esc(q.window) + ': ' + esc(names.length === lists.sections.length ? 'All sections' : names.join(', ')) + '</span><button class="btn line sm" data-a="station">Change</button></div>' + (mine
          ? '<div class="plate"><div class="num">' + esc(mine.number) + '</div><div><div class="nm">' + esc(mine.name) + prio(mine) + '</div><div>' + esc(mine.service) + (mine.purpose ? ': ' + esc(mine.purpose) : '') + '</div><div class="muted small">' + esc([nm(lists.client_types, mine.client_type), addr(mine), mine.contact].filter(Boolean).join(', ')) + '. Called ' + time(mine.called_at) + '.' + (mine.remarks ? ' ' + esc(mine.remarks) : '') + '</div></div><div class="acts"><button class="btn" data-v="done" data-id="' + mine.id + '">Finish</button><button class="btn line" data-v="recall" data-id="' + mine.id + '">Call again</button><button class="btn line" data-v="request" data-id="' + mine.id + '">File a request</button><button class="btn line" data-v="transfer" data-id="' + mine.id + '">Send to another section</button><button class="btn bad" data-v="no_show" data-id="' + mine.id + '">No show</button></div></div>'
          : '<button class="btn gold nextbtn" data-a="next"' + (my.length ? '' : ' disabled') + '>' + (my.length ? 'Call next: ' + esc(my[0].number) : 'No one is waiting for you') + '</button>');
      var row = function (v, b) { return '<tr><td class="qn">' + esc(v.number || v.code) + '</td><td><b>' + esc(v.name) + '</b>' + prio(v) + '<small>' + esc(v.service) + ', ' + esc(v.section) + '</small></td><td class="nowrap">' + (v.time_in ? time(v.time_in) : '') + '</td><td class="right nowrap">' + b + '</td></tr>'; }, btn = function (a, t, v, c) { return '<button class="btn sm ' + (c || 'line') + '" data-v="' + a + '" data-id="' + v.id + '">' + t + '</button> '; };
      m.innerHTML = head('Queue', q.done + (q.done === 1 ? ' client' : ' clients') + ' finished today', '<button class="btn" data-a="visit">Add a client</button><a class="btn line" href="/display" target="_blank" rel="noopener">Open waiting area screen</a>') + '<section class="desk">' + desk + '</section><div class="cols"><section class="box"><header><h2>Waiting (' + q.waiting.length + ')</h2></header>' +
        table(['Number', 'Client', 'Time in', ''], q.waiting.map(function (v) { return row(v, (q.window && !mine ? btn('call', 'Call', v) : '') + btn('cancel', 'Remove', v, 'bad')); }), 'No one is waiting. Clients appear here after they get a number.', 'stack') + '</section><div>' +
        '<section class="box"><header><h2>At the windows</h2></header>' + table(['Number', 'Client', 'Window'], q.serving.map(function (v) { return '<tr><td class="qn">' + esc(v.number) + '</td><td><b>' + esc(v.name) + '</b><small>' + esc(v.service) + '</small></td><td>' + esc(v.window) + '<small>' + esc(v.staff_name || '') + '</small></td></tr>'; }), 'No client is being served.') + '</section>' +
        (q.registered.length ? '<section class="box"><header><h2>Registered from home for today</h2></header>' + table(['Code', 'Client', '', ''], q.registered.map(function (v) { return row(v, btn('arrive', 'Arrived', v)); }), '', 'stack') + '</section>' : '') +
        (q.inside.length ? '<section class="box"><header><h2>In the office, logbook only</h2></header>' + table(['', 'Client', 'Time in', ''], q.inside.map(function (v) { return row({ number: ' ', name: v.name, service: v.service, section: v.section, time_in: v.time_in, priority: v.priority }, btn('done', 'Time out', v)); }), '', 'stack') + '</section>' : '') +
        (q.missed.length ? '<section class="box"><header><h2>No show</h2></header>' + table(['Number', 'Client', 'Time in', ''], q.missed.map(function (v) { return row(v, q.window && !mine && v.number ? btn('call', 'Call', v) : ''); }), '', 'stack') + '</section>' : '') + '</div></div>';
    }, 3000);
  };
  function station() {
    var q = P.queue.data; dialog('Your window', f('window', 'Window', sel('window', lists.windows.map(function (w) { return [w, w]; }), q.window, 'Choose')) + '<fieldset class="f" data-f="sections"><legend>Sections you serve</legend><div class="cks">' + lists.sections.map(function (s) { return ck('s' + s.id, esc(s.name) + ' <span class="muted">(' + esc(s.prefix) + ')</span>', q.sections.indexOf(s.id) >= 0); }).join('') + '</div></fieldset>', SAVE('Save window'), function (d, close) { return api('PUT', 'station', { window: d.window, sections: lists.sections.filter(function (s) { return d['s' + s.id]; }).map(function (s) { return s.id; }) }).then(function () { close(); reload(); }); }, true);
  }

  function monthStart() { return lists.today.slice(0, 8) + '01'; }
  function rangeTools(from, to, extra) { return '<div class="tools">' + f('from', 'From', inp('from', from, 'type="date"')) + f('to', 'To', inp('to', to, 'type="date"')) + (extra || '') + '</div>'; }
  var keep = {};
  P.logbook = function (m) {
    var k = keep.log = keep.log || { from: lists.today, to: lists.today, q: '', section: '' };
    m.innerHTML = head('Client logbook', '', '<button class="btn" data-a="visit">Add a client</button><a class="btn line" id="xl">Download Excel</a>') + '<section class="box"><header><form style="flex:1">' + rangeTools(k.from, k.to, f('section', 'Section', sel('section', lists.sections.map(function (s) { return [s.id, s.name]; }), k.section, 'All sections')) + f('q', 'Search', inp('q', k.q, 'type="search" placeholder="Name, number or purpose"'), { cls: 'grow' })) + '</form></header><div id="out"></div></section>';
    var fm = m.querySelector('form'), t; fm.onsubmit = function (e) { e.preventDefault(); load(); }; fm.oninput = function () { clearTimeout(t); t = setTimeout(load, 300); };
    function load() {
      var d = data(fm); Object.assign(k, d); var qs = new URLSearchParams(d).toString(); m.querySelector('#xl').href = '/api/reports/logbook?' + qs;
      return api('GET', 'visits?' + qs).then(function (r) { P.logbook.all = {}; var o = m.querySelector('#out'); if (!o) return; o.innerHTML = table(['Date', 'Number', 'Client', 'Service', 'Time in', 'Time out', 'Status'], r.visits.map(function (v) { P.logbook.all[v.id] = v; return '<tr class="click" data-visit="' + v.id + '" tabindex="0"><td class="nowrap">' + day(v.visit_date) + '</td><td class="qn">' + esc(v.number || '') + '</td><td><b>' + esc(v.name) + '</b>' + prio(v) + '<small>' + esc([nm(lists.client_types, v.client_type), addr(v)].filter(Boolean).join(', ')) + '</small></td><td>' + esc(v.service) + '<small>' + esc(v.purpose) + '</small></td><td class="nowrap" data-l="In">' + time(v.time_in) + '</td><td class="nowrap" data-l="Out">' + time(v.time_out) + '</td><td>' + vtag(v.status) + '</td></tr>'; }), 'No clients found for these dates.', 'stack'); }).catch(fail);
    }
    page.reload = load; load();
  };
  P.requests = function (m, sub) {
    var k = keep.req = keep.req || { status: 'open', q: '', section: '' }; if (sub) k.status = sub;
    m.innerHTML = head('Requests', '', '<button class="btn" data-a="req">File a request</button><a class="btn line" id="xl">Download Excel</a>') + '<section class="box"><header><form style="flex:1"><div class="tools">' + f('status', 'Show', sel('status', [['open', 'Open requests'], ['overdue', 'Overdue'], ['', 'All requests']].concat(lists.statuses), k.status)) + f('section', 'Section', sel('section', lists.sections.map(function (s) { return [s.id, s.name]; }), k.section, 'All sections')) + f('q', 'Search', inp('q', k.q, 'type="search" placeholder="Name, tracking number, contact or details"'), { cls: 'grow' }) + '</div></form></header><div id="out"></div></section>';
    var fm = m.querySelector('form'), t; fm.onsubmit = function (e) { e.preventDefault(); load(); }; fm.oninput = function () { clearTimeout(t); t = setTimeout(load, 300); };
    function load() {
      var d = data(fm); Object.assign(k, d); var qs = new URLSearchParams(d).toString(); m.querySelector('#xl').href = '/api/reports/requests?from=2000-01-01&to=' + lists.today + '&' + qs;
      return api('GET', 'requests?' + qs).then(function (r) { var o = m.querySelector('#out'); if (o) o.innerHTML = table(['Tracking number', 'Client', 'Service', 'Status', 'Filed', 'Target date', 'Assigned to'], r.requests.map(function (x) { return '<tr class="click" data-req="' + x.id + '" tabindex="0"><td class="nowrap"><b>' + esc(x.tracking) + '</b></td><td><b>' + esc(x.name) + '</b><small>' + esc(x.contact) + '</small></td><td>' + esc(x.service) + '<small>' + esc(x.section) + '</small></td><td>' + rtag(x) + '</td><td class="nowrap" data-l="Filed">' + day(x.filed_at) + '</td><td class="nowrap" data-l="Target">' + day(x.due_date) + '</td><td>' + esc(x.assigned_name || '') + '</td></tr>'; }), 'No requests match. Change the filter, or file a new request.', 'stack'); }).catch(fail);
    }
    page.reload = load; load();
  };
  P.reports = function (m) {
    var k = keep.rep = keep.rep || { from: monthStart(), to: lists.today };
    m.innerHTML = head('Reports', 'Excel files have the DAR heading and the names for signature from Settings.') + '<section class="box"><header><form style="flex:1">' + rangeTools(k.from, k.to) + '</form></header><div class="pad tools" id="dl"></div></section><div id="out"></div>';
    var fm = m.querySelector('form'); fm.onsubmit = function (e) { e.preventDefault(); }; fm.onchange = load;
    function load() {
      Object.assign(k, data(fm)); var qs = new URLSearchParams(k).toString();
      m.querySelector('#dl').innerHTML = [['logbook', 'Client logbook'], ['summary', 'Client summary'], ['requests', 'Client requests']].concat(me.role === 'admin' ? [['csm', 'Satisfaction (CSM)']] : []).map(function (r) { return '<a class="btn line" href="/api/reports/' + r[0] + '?' + qs + '">Download ' + r[1].charAt(0).toLowerCase() + r[1].slice(1) + '</a>'; }).join('');
      return api('GET', 'summary?' + qs).then(function (s) { var o = m.querySelector('#out'); if (!o) return; o.innerHTML = '<h2 style="margin:6px 0 14px">' + s.total + (s.total === 1 ? ' client' : ' clients') + ', ' + day(s.from) + (s.from === s.to ? '' : ' to ' + day(s.to)) + '</h2>' + (s.total ? '<div class="cols">' + [0, 1].map(function (c) { return '<div>' + s.groups.filter(function (_, i) { return i % 2 === c; }).map(function (g) { return '<section class="box"><header><h2>' + g.title + '</h2></header>' + table([g.title.replace('By ', '').replace(/^./, function (x) { return x.toUpperCase(); }), '#Clients'], g.rows.map(function (r) { return '<tr><td>' + esc(r.label || 'Not stated') + '</td><td class="n">' + r.n + '</td></tr>'; }), '') + '</section>'; }).join('') + '</div>'; }).join('') + '</div>' : ''); }).catch(fail);
    }
    page.reload = load; load();
  };
  P.csm = function (m) {
    var k = keep.csm = keep.csm || { from: monthStart(), to: lists.today };
    m.innerHTML = head('Client satisfaction', 'Based on the ARTA Client Satisfaction Measurement form', '<a class="btn line" id="xl">Download Excel</a>') + '<section class="box"><header><form style="flex:1">' + rangeTools(k.from, k.to) + '</form></header><div id="out"></div></section><div id="more"></div>';
    var fm = m.querySelector('form'); fm.onsubmit = function (e) { e.preventDefault(); }; fm.onchange = load;
    var pc = function (x) { return x == null ? 'N/A' : (Math.round(x * 10) / 10) + '%'; };
    function load() {
      Object.assign(k, data(fm)); var qs = new URLSearchParams(k).toString(); m.querySelector('#xl').href = '/api/reports/csm?' + qs;
      return api('GET', 'csm?' + qs).then(function (s) {
        var o = m.querySelector('#out'), x = m.querySelector('#more'); if (!o) return;
        if (!s.responses) { o.innerHTML = '<p class="empty">No survey answers for these dates. Print the survey QR code and place it at the exit.</p>'; x.innerHTML = ''; return; }
        o.innerHTML = '<div class="pad"><div class="score"><div><b>' + pc(s.overall) + '</b></div><div><h2>' + s.rating + '</h2><p class="muted">' + s.responses + (s.responses === 1 ? ' answer' : ' answers') + '. Score is the share of Agree and Strongly agree in SQD1 to SQD8, without N/A.</p></div></div></div>';
        x.innerHTML = '<div class="cols"><section class="box"><header><h2>Service quality</h2></header><div class="pad bars">' + s.dims.map(function (d, i) { return '<div class="r"><span title="' + esc(d.en) + '">SQD' + i + ' ' + esc(d.name) + '</span><div class="t"><i style="width:' + (d.pct || 0) + '%"></i></div><b>' + pc(d.pct) + '</b></div>'; }).join('') + '</div></section><section class="box"><header><h2>By service</h2></header>' + table(['Service', '#Answers', '#Score'], s.services.map(function (v) { return '<tr><td>' + esc(v.service) + '</td><td class="n">' + v.n + '</td><td class="n">' + pc(v.pct) + '</td></tr>'; }), '') + '</section></div>' +
          '<div class="cols"><section class="box"><header><h2>Suggestions</h2></header>' + (s.comments.map(function (c) { return '<div class="quote"><p>' + esc(c.text) + '</p><span class="small muted">' + day(c.day) + ', ' + esc(c.service) + (c.email ? ', ' + esc(c.email) : '') + '</span></div>'; }).join('') || '<p class="empty">No written suggestions for these dates.</p>') + '</section><section class="box"><header><h2>Citizen\'s Charter</h2></header><div class="pad">' + s.cc.map(function (c) { return '<h3 style="margin:0 0 4px">' + c.key.toUpperCase() + '. ' + esc(c.en) + '</h3><table style="margin-bottom:14px"><tbody>' + c.options.map(function (a) { return '<tr><td style="padding:5px 0">' + esc(a.en) + '</td><td class="n" style="padding:5px 0">' + a.n + '</td></tr>'; }).join('') + '</tbody></table>'; }).join('') + '</div></section></div>';
      }).catch(fail);
    }
    page.reload = load; load();
  };
  var POSTER = { checkin: ['Kumuha ng numero', 'I-scan gamit ang camera ng cellphone', 'Scan to get your queue number'], feedback: ['Kumusta ang serbisyo?', 'I-scan at sagutan ang maikling survey', 'Scan to answer our client survey'], track: ['Status ng request', 'I-scan para tingnan ang request ninyo', 'Scan to check your request'], home: ['Serbisyo ng DAR Batangas', 'Magparehistro o mag-file ng request kahit nasa bahay', 'Register or file a request from home'] };
  P.qr = function (m) {
    api('GET', 'links').then(function (l) {
      var card = function (k, t, s, extra) { return '<section class="box"><h2>' + t + '</h2><p class="muted small">' + s + '</p><img src="/api/qr/' + k + '?' + Date.now() + '" alt="QR code: ' + t + '"><button class="btn sm" data-poster="' + k + '">Print poster</button>' + (extra || '<button class="btn line sm" data-copy="' + esc(l[k]) + '">Copy link</button>') + '</section>'; };
      m.innerHTML = head('QR codes and screens', 'Print these on A4 paper, or open the screens on the device that will show them.') + '<div class="qrs">' + card('checkin', 'Get a number', 'Place at the entrance only. Anyone with this code can join today\'s queue.', me.role === 'admin' ? '<button class="btn bad sm" data-a="newkey">Replace this code</button>' : ' ') + card('feedback', 'Client survey', 'Place at the exit and at each window.') + card('home', 'From home', 'Share on Facebook or print for municipal offices.') + card('track', 'Check a request', 'Place beside the releasing window.') +
        '<section class="box"><h2>Entrance tablet or PC</h2><p class="muted small">Open this link on the device, then use full screen. It clears itself when a client walks away.</p><a class="btn sm" href="' + esc(l.kiosk) + '" target="_blank" rel="noopener">Open tablet page</a><button class="btn line sm" data-copy="' + esc(l.kiosk) + '">Copy link</button></section><section class="box"><h2>Waiting area screen</h2><p class="muted small">Open on the TV or monitor. Press "Turn on the voice call" once each time it is opened.</p><a class="btn sm" href="/display" target="_blank" rel="noopener">Open screen</a><button class="btn line sm" data-copy="' + esc(l.display) + '">Copy link</button></section></div>';
    }).catch(fail); page.reload = function () { P.qr(m); };
  };
  function poster(k) {
    var p = POSTER[k], o = document.querySelector('.poster'); if (o) o.remove(); o = document.createElement('div'); o.className = 'poster';
    o.innerHTML = '<img class="l" src="/logo.png" alt=""><div class="bandp" style="margin-top:5mm"><h1>' + p[0] + '</h1><p>' + p[1] + '</p></div><img class="q" alt=""><p>' + p[2] + '</p>'; document.body.appendChild(o);
    var q = o.querySelector('.q'); q.onload = function () { window.print(); }; q.src = '/api/qr/' + k + '?' + Date.now();
  }
  P.settings = function (m, sub) {
    var tabs = [['office', 'Office'], ['services', 'Services'], ['sections', 'Sections'], ['staff', 'Staff accounts'], ['activity', 'Activity']], cur = sub || 'office';
    page.reload = function () { P.settings(m, sub); };
    Promise.all([api('GET', 'settings'), cur === 'activity' ? api('GET', 'activity') : null]).then(function (r) {
      var d = r[0], s = d.settings, off = function (x) { return x.active ? '' : ' <span class="tag">Hidden</span>'; }; P.settings.data = d;
      var h = head('Settings') + '<div class="tools" style="margin-bottom:16px">' + tabs.map(function (t) { return '<a class="btn sm ' + (t[0] === cur ? '' : 'line') + '"' + (t[0] === cur ? ' aria-current="page"' : '') + ' href="#settings/' + t[0] + '">' + t[1] + '</a>'; }).join('') + '</div>';
      if (cur === 'office') h += '<form class="box pad"><div class="g2">' + f('office_name', 'Office name', inp('office_name', s.office_name)) + f('office_contact', 'Contact number or email', inp('office_contact', s.office_contact), { opt: 1 }) + f('office_address', 'Address', inp('office_address', s.office_address), { opt: 1 }) + f('office_hours', 'Office hours', inp('office_hours', s.office_hours)) + f('windows', 'Windows or tables', area('windows', s.windows), { cls: 'all', help: 'One on each line. These are the names called on the waiting area screen.' }) + '</div><h2 style="margin:10px 0">Names for signature on reports</h2><div class="g2">' + f('prepared_by', 'Prepared by', inp('prepared_by', s.prepared_by), { opt: 1 }) + f('prepared_by_position', 'Position', inp('prepared_by_position', s.prepared_by_position), { opt: 1 }) + f('noted_by', 'Noted by', inp('noted_by', s.noted_by), { opt: 1 }) + f('noted_by_position', 'Position', inp('noted_by_position', s.noted_by_position), { opt: 1 }) + '</div><button class="btn" type="submit">Save settings</button> <a class="btn line" href="/api/backup">Download a backup</a></form>';
      if (cur === 'services') h += '<section class="box"><header><h2>Services</h2><button class="btn sm" data-a="svc">Add a service</button></header>' + table(['Service', 'Section', 'Target', 'Online request', ''], d.services.map(function (x) { return '<tr><td><b>' + esc(x.name_en) + '</b>' + off(x) + '<small>' + esc(x.name_tl) + '</small></td><td>' + esc(x.section) + '</td><td class="nowrap">' + (x.target_days ? x.target_days + (x.target_days === 1 ? ' working day' : ' working days') : 'Not set') + '</td><td>' + (x.requestable ? 'Yes' : 'No') + '</td><td class="right"><button class="btn line sm" data-svc="' + x.id + '">Edit</button></td></tr>'; }), '', 'stack') + '</section>';
      if (cur === 'sections') h += '<section class="box"><header><h2>Sections</h2><button class="btn sm" data-a="sec">Add a section</button></header>' + table(['Letter', 'Section', ''], d.sections.map(function (x) { return '<tr><td class="qn">' + esc(x.prefix) + '</td><td><b>' + esc(x.name) + '</b>' + off(x) + '</td><td class="right"><button class="btn line sm" data-sec="' + x.id + '">Edit</button></td></tr>'; }), '', 'stack') + '</section>';
      if (cur === 'staff') h += '<section class="box"><header><h2>Staff accounts</h2><button class="btn sm" data-a="stf">Add an account</button></header>' + table(['Name', 'Username', 'Access', ''], d.staff.map(function (x) { return '<tr><td><b>' + esc(x.name) + '</b>' + (x.active ? '' : ' <span class="tag">Turned off</span>') + '</td><td>' + esc(x.username) + '</td><td>' + (x.role === 'admin' ? 'Administrator' : 'Staff') + '</td><td class="right"><button class="btn line sm" data-stf="' + x.id + '">Edit</button></td></tr>'; }), '', 'stack') + '</section>';
      if (cur === 'activity') h += '<section class="box"><header><h2>Latest activity</h2></header>' + table(['Time', 'Staff', 'Action'], r[1].activity.map(function (a) { return '<tr><td class="nowrap">' + day(a.at) + ', ' + time(a.at) + '</td><td>' + esc(a.staff_name) + '</td><td>' + esc(a.action) + '<small>' + esc(a.detail) + '</small></td></tr>'; }), 'No activity yet.') + '</section>';
      m.innerHTML = h; var fm = m.querySelector('form'); if (fm) wire(fm, function (x) { return api('PUT', 'settings', x).then(loadLists).then(function () { toast('Settings saved'); }); });
    }).catch(fail);
  };
  function afterSet(close, t) { return loadLists().then(function () { close(); toast(t); reload(); }); }
  function editService(x) { x = x || { active: 1, requestable: 1 }; var d = P.settings.data; dialog(x.id ? 'Edit service' : 'Add a service', f('name_en', 'Name in English', inp('name_en', x.name_en, 'maxlength="120"')) + f('name_tl', 'Name in Filipino', inp('name_tl', x.name_tl, 'maxlength="120"')) + '<div class="g2">' + f('section_id', 'Section', sel('section_id', d.sections.map(function (s) { return [s.id, s.name]; }), x.section_id, 'Choose')) + f('target_days', 'Target working days', inp('target_days', x.target_days || '', 'type="number" min="1" max="365"'), { opt: 1, help: 'Sets the target date of each request. Holidays are not counted out.' }) + '</div>' + f('requirements', 'What the client should bring', area('requirements', x.requirements, 'maxlength="1500"'), { opt: 1 }) + ck('requestable', 'Clients can file this as a request and track it', x.requestable) + ck('active', 'Show this service to clients', x.active), SAVE('Save service'), function (b, close) { return api('POST', 'services' + (x.id ? '/' + x.id : ''), b).then(function () { return afterSet(close, 'Service saved'); }); }); }
  function editSection(x) { x = x || { active: 1 }; dialog(x.id ? 'Edit section' : 'Add a section', f('name', 'Section name', inp('name', x.name, 'maxlength="80"')) + f('prefix', 'Letter for queue numbers', inp('prefix', x.prefix, 'maxlength="3"'), { help: 'For example, L gives L-001.' }) + ck('active', 'Use this section', x.active), SAVE('Save section'), function (b, close) { return api('POST', 'sections' + (x.id ? '/' + x.id : ''), b).then(function () { return afterSet(close, 'Section saved'); }); }, true); }
  function editStaff(x) { x = x || { active: 1, role: 'staff' }; dialog(x.id ? 'Edit account' : 'Add an account', f('name', 'Full name', inp('name', x.name, 'maxlength="80" autocomplete="off"')) + f('username', 'Username', inp('username', x.username, 'maxlength="40" autocomplete="off" autocapitalize="off"')) + f('role', 'Access', sel('role', [['staff', 'Staff: queue, logbook, requests'], ['admin', 'Administrator: everything']], x.role)) + f('password', x.id ? 'New temporary password' : 'Temporary password', inp('password', '', 'type="password" autocomplete="new-password"'), { opt: !!x.id, help: 'At least 8 characters. The staff member changes it at the first sign in.' }) + ck('active', 'Account can sign in', x.active), SAVE('Save account'), function (b, close) { return api('POST', 'staff' + (x.id ? '/' + x.id : ''), b).then(function () { return afterSet(close, 'Account saved'); }); }, true); }

  // ---------------------------------------------------------------- clicks
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-a],[data-v],[data-req],[data-visit],[data-poster],[data-copy],[data-svc],[data-sec],[data-stf]'); if (!t) { if (document.body.classList.contains('nav-open') && !e.target.closest('.side')) document.body.classList.remove('nav-open'); return; }
    var d = t.dataset, by = function (list, id) { return P.settings.data[list].filter(function (x) { return x.id === +id; })[0]; };
    if (d.a === 'visit') newVisit(); else if (d.a === 'req') newRequest(); else if (d.a === 'station') station(); else if (d.a === 'next') { t.disabled = true; api('POST', 'queue/next').then(reload, function (x) { fail(x); reload(); }); }
    else if (d.a === 'menu') { document.body.classList.toggle('nav-open'); } else if (d.a === 'out') api('POST', 'logout').then(function () { me = null; boot(); }); else if (d.a === 'pw') password(); else if (d.a === 'svc') editService(); else if (d.a === 'sec') editSection(); else if (d.a === 'stf') editStaff();
    else if (d.a === 'newkey') confirmBox('Replace the entrance code?', 'The printed entrance poster and the tablet link will stop working. Print a new poster and open the new tablet link after this.', 'Replace code', function () { return api('POST', 'office-key').then(function () { toast('Entrance code replaced'); reload(); }); });
    else if (d.v) { var v = P.queue.all[d.id]; if (d.v === 'transfer') transfer(v); else if (d.v === 'request') newRequest(v); else if (d.v === 'cancel') confirmBox('Remove from the queue?', esc(v.number) + ' ' + esc(v.name) + ' will be marked as cancelled.', 'Remove client', function () { return api('POST', 'visits/' + v.id + '/cancel').then(reload); }); else { t.disabled = true; act(d.id, d.v, null, { recall: 'Called again', arrive: 'Number given' }[d.v]); } }
    else if (d.req) openRequest(d.req); else if (d.visit) editVisit(P.logbook.all[d.visit]); else if (d.poster) poster(d.poster); else if (d.svc) editService(by('services', d.svc)); else if (d.sec) editSection(by('sections', d.sec)); else if (d.stf) editStaff(by('staff', d.stf));
    else if (d.copy) { if (navigator.clipboard) navigator.clipboard.writeText(d.copy).then(function () { toast('Link copied'); }, function () { prompt('Copy this link', d.copy); }); else prompt('Copy this link', d.copy); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches && e.target.matches('tr.click')) e.target.click(); });

  // ---------------------------------------------------------------- shell
  var IC = { home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>', queue: '<path d="M4 6h16M4 12h10M4 18h6"/><circle cx="18" cy="16" r="3"/>', logbook: '<path d="M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 8h6M9 12h6"/>', requests: '<path d="M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h4"/>', reports: '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>', csm: '<circle cx="12" cy="12" r="9"/><path d="M8 14c1 1.500 2.400 2.200 4 2.200s3-.7 4-2.200M9 9.500h.01M15 9.500h.01"/>', qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2"/>', settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>' };
  var NAV = [['home', 'Today'], ['queue', 'Queue'], ['logbook', 'Client logbook'], ['requests', 'Requests'], ['reports', 'Reports'], ['csm', 'Satisfaction', 1], ['qr', 'QR codes and screens'], ['settings', 'Settings', 1]];
  function allowed() { return NAV.filter(function (n) { return !n[2] || me.role === 'admin'; }); }
  function nav() { var cur = page && page.name, el = document.getElementById('nav'); if (el) el.innerHTML = allowed().map(function (n) { var b = n[0] === 'queue' ? badge.waiting : n[0] === 'requests' ? badge.open : 0; return '<a href="#' + n[0] + '"' + (n[0] === cur ? ' aria-current="page"' : '') + '><svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + IC[n[0]] + '</svg>' + n[1] + (b ? '<i>' + b + '</i>' : '') + '</a>'; }).join(''); }
  function reload() { if (page && page.reload) page.reload(); }
  function route() {
    if (!me || me.must_change) return; clearInterval(timer); var h = location.hash.slice(1).split('/'), n = allowed().some(function (x) { return x[0] === h[0]; }) ? h[0] : 'home';
    page = { name: n }; document.body.classList.remove('nav-open'); nav(); var host = document.getElementById('page'), m = document.createElement('div'); host.innerHTML = ''; host.appendChild(m); P[n](m, h[1]); window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  function loadLists() { return api('GET', 'lists').then(function (l) { lists = l; }); }
  function password(first) {
    var d = dialog(first ? 'Choose your own password' : 'Change password', (first ? '<p style="margin-bottom:14px">You signed in with a temporary password. Set a new one to continue.</p>' : '') + f('current', first ? 'Temporary password' : 'Current password', inp('current', '', 'type="password" autocomplete="current-password"')) + f('password', 'New password', inp('password', '', 'type="password" autocomplete="new-password"'), { help: 'At least 8 characters.' }), '<button type="submit" class="btn">Save password</button>', function (b, close) { return api('POST', 'password', b).then(function () { close(); toast('Password changed'); if (first) boot(); }); }, true);
    if (first) { d.el.querySelector('.x').remove(); d.el.addEventListener('cancel', function (e) { e.preventDefault(); }); }
  }
  function signIn(setup) {
    root.innerHTML = '<div class="login"><form><img src="/logo.png" alt=""><h1>' + (setup ? 'Create the administrator account' : 'Staff sign in') + '</h1><p>' + (setup ? 'This is the first account. You can add staff accounts after this.' : 'DAR Batangas Client Services') + '</p>' + (setup ? f('name', 'Full name', inp('name', '', 'maxlength="80" autocomplete="name"')) : '') + f('username', 'Username', inp('username', '', 'maxlength="40" autocomplete="username" autocapitalize="off" spellcheck="false"')) + f('password', 'Password', inp('password', '', 'type="password" autocomplete="' + (setup ? 'new' : 'current') + '-password"'), setup ? { help: 'At least 8 characters. Keep it safe: it opens all client records.' } : {}) + '<button class="btn" type="submit">' + (setup ? 'Create account' : 'Sign in') + '</button></form></div>';
    wire(root.querySelector('form'), function (d) { return api('POST', setup ? 'setup' : 'login', d).then(boot); }); root.querySelector('input').focus();
  }
  function boot() {
    clearInterval(timer); page = null;
    return api('GET', 'me').then(function (r) {
      if (!r.staff) return signIn(r.setup); me = r.staff;
      if (me.must_change) { root.innerHTML = '<div class="login"></div>'; return password(true); }
      return loadLists().then(function () {
        root.innerHTML = '<div class="shell"><aside class="side"><div class="brand"><img src="/logo.png" alt=""><div><b>DAR Batangas</b><span>Client Services</span></div></div><nav id="nav" aria-label="Main"></nav><div class="who"><b>' + esc(me.name) + '</b><br><button data-a="pw">Change password</button><button data-a="out">Sign out</button></div></aside><div><div class="burger"><button data-a="menu">Menu</button><img src="/logo.png" alt="">Client Services</div><main class="page" id="page"></main></div></div>'; route();
      });
    }).catch(function (e) { root.innerHTML = '<div class="login"><form><h1>Cannot open the page</h1><p>' + esc(e.message) + '</p><button class="btn" type="button" id="again">Try again</button></form></div>'; document.getElementById('again').onclick = boot; });
  }
  boot();
})();
