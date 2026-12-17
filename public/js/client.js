'use strict';
/* Client pages. Filipino is the default language; every text is written as L('Filipino', 'English'). */
(function () {
  var app = document.getElementById('app'), cfg = null, timer = null, view = 'home', arg = null;
  var params = new URLSearchParams(location.search), key = params.get('k') || '', kiosk = /^\/kiosk/.test(location.pathname);
  var mem = { get: function (k) { try { return localStorage.getItem('dar_' + k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem('dar_' + k, v); } catch (e) { /* storage is off: the page still works */ } } };
  var lang = kiosk ? 'tl' : mem.get('lang') === 'en' ? 'en' : 'tl';
  function L(tl, en) { return lang === 'en' ? en : tl; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nonce() { var a = new Uint8Array(16); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  if (kiosk) document.body.classList.add('kiosk');

  var MT = ['Enero', 'Pebrero', 'Marso', 'Abril', 'Mayo', 'Hunyo', 'Hulyo', 'Agosto', 'Setyembre', 'Oktubre', 'Nobyembre', 'Disyembre'], ME = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DT = ['Linggo', 'Lunes', 'Martes', 'Miyerkules', 'Huwebes', 'Biyernes', 'Sabado'], DE = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function day(s, week) {
    if (!s) return ''; var y = +s.slice(0, 4), m = +s.slice(5, 7) - 1, d = +s.slice(8, 10), w = new Date(Date.UTC(y, m, d)).getUTCDay();
    return (week ? L(DT[w], DE[w]) + ', ' : '') + L(d + ' ' + MT[m] + ' ' + y, ME[m] + ' ' + d + ', ' + y);
  }
  function clock(s) { var h = +s.slice(11, 13); return (h % 12 || 12) + ':' + s.slice(14, 16) + (h < 12 ? ' AM' : ' PM'); }

  /* server messages that clients can meet, in Filipino */
  var TL = {
    'Enter the full name.': 'Ilagay ang buong pangalan.', 'Choose the client type.': 'Piliin kung anong uri ng kliyente.', 'Choose male or female.': 'Piliin kung lalaki o babae.',
    'Enter a valid contact number, such as 0917 123 4567.': 'Ilagay ang tamang numero, halimbawa 0917 123 4567.', 'Choose the city or municipality.': 'Piliin ang lungsod o bayan.', 'Choose the service you need.': 'Piliin ang serbisyong kailangan.',
    'Please agree to the privacy notice to continue.': 'Kailangan ang pagsang-ayon sa privacy notice para magpatuloy.', 'Choose the day of your visit.': 'Piliin ang araw ng pagbisita.', 'Choose a day from today up to one month ahead.': 'Pumili ng araw mula ngayon hanggang isang buwan.',
    'The office is closed on Saturday and Sunday. Choose a weekday.': 'Sarado ang opisina tuwing Sabado at Linggo. Pumili ng ibang araw.', 'Enter a contact number so the office can reach you.': 'Ilagay ang numero para matawagan kayo ng opisina.',
    'Enter a valid email address, or leave it blank.': 'Ilagay ang tamang email, o iwanang blangko.', 'Describe what you need, such as the title number or lot location.': 'Ilarawan ang kailangan, gaya ng numero ng titulo o lokasyon ng lote.',
    'We could not find that code. Check the letters and numbers, then try again.': 'Hindi makita ang code. Suriin ang mga letra at numero, saka subukan muli.', 'We could not find that tracking number. Check the letters and numbers, then try again.': 'Hindi makita ang tracking number. Suriin ang mga letra at numero, saka subukan muli.',
    'You already answered the survey for this visit. Thank you.': 'Nasagutan na ninyo ang survey para sa pagbisitang ito. Salamat po.', 'Enter a valid age, or leave it blank.': 'Ilagay ang tamang edad, o iwanang blangko.', 'Too many tries. Please wait a few minutes, then try again.': 'Masyadong maraming subok. Maghintay ng ilang minuto, saka subukan muli.',
    'This registration is already closed. Please get a new number.': 'Sarado na ang rehistrong ito. Kumuha po ng bagong numero.', 'Scan the QR code at the DAR office entrance to get your number.': 'I-scan ang QR code sa pasukan ng DAR para makuha ang numero.'
  };
  function api(method, url, body) {
    return fetch('/api/' + url, { method: method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .catch(function () { throw { message: L('Walang koneksyon. Suriin ang internet, saka subukan muli.', 'No connection. Check the internet, then try again.') }; })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw { message: lang === 'tl' && TL[j.error] ? TL[j.error] : j.error || 'Error', field: j.field, status: r.status }; return j; }); });
  }

  var I = {
    num: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 5v2M9 11v2M9 17v2M13 10h4M13 14h3"/>', file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
    find: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', face: '<circle cx="12" cy="12" r="9"/><path d="M8 14c1 1.5 2.4 2.2 4 2.2s3-.7 4-2.2M9 9.5h.01M15 9.5h.01"/>', back: '<path d="m14 6-6 6 6 6"/>', cal: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/>', print: '<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3"/><path d="M7 14h10v7H7z"/>'
  };
  function icon(n) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + I[n] + '</svg>'; }

  // ---------------------------------------------------------------- navigation
  var PATH = { home: '/', checkin: '/checkin', request: '/request', track: '/track', feedback: '/feedback' };
  function go(v, a, replace) {
    view = v; arg = a || null;
    if (!kiosk) {
      var u = v === 'ticket' ? '/t/' + a : (PATH[v] || '/') + (key && v !== 'home' ? '?k=' + encodeURIComponent(key) : key ? '?k=' + encodeURIComponent(key) : '');
      history[replace ? 'replaceState' : 'pushState']({ v: v, a: arg }, '', u);
    }
    render(); window.scrollTo(0, 0);
  }
  function fromUrl() {
    var p = location.pathname, m = /^\/t\/([A-Za-z0-9-]+)/.exec(p);
    if (m) { view = 'ticket'; arg = m[1]; } else { var n = p.replace(/\//g, ''); view = PATH[n] ? n : 'home'; arg = null; }
  }
  window.addEventListener('popstate', function () { if (!kiosk) { fromUrl(); render(); } });
  function backBtn() { return '<button type="button" class="back" data-go="home">' + icon('back') + L('Bumalik', 'Back') + '</button>'; }
  app.addEventListener('click', function (e) { var b = e.target.closest('[data-go]'); if (b) go(b.getAttribute('data-go'), b.getAttribute('data-arg')); });
  document.getElementById('home-link').addEventListener('click', function (e) { e.preventDefault(); go('home'); });
  document.querySelector('.lang').addEventListener('click', function (e) {
    var b = e.target.closest('[data-lang]'); if (!b || b.dataset.lang === lang) return;
    var forms = function () { return Array.prototype.slice.call(app.querySelectorAll('form')); }, keep = forms().map(snapshot);
    lang = b.dataset.lang; if (!kiosk) mem.set('lang', lang); render(true);
    forms().forEach(function (f, i) { if (keep[i]) restore(f, keep[i]); });
  });
  function snapshot(f) { return Array.prototype.map.call(f.elements, function (x) { return { n: x.name, v: x.value, c: x.checked, t: x.type }; }); }
  function restore(f, s) { s.forEach(function (o) { if (!o.n) return; Array.prototype.forEach.call(f.elements, function (x) { if (x.name !== o.n) return; if (o.t === 'radio' || o.t === 'checkbox') { if (x.value === o.v) x.checked = o.c; } else x.value = o.v; }); }); paint(f); f.dispatchEvent(new Event('change')); }

  // ---------------------------------------------------------------- form pieces
  function field(name, label, control, o) {
    o = o || {}; var opt = o.optional ? ' <span class="opt">' + L('(hindi kailangan)', '(optional)') + '</span>' : '';
    if (o.group) return '<fieldset class="f" data-f="' + name + '"><legend>' + label + opt + '</legend>' + control + '</fieldset>';
    return '<div class="f" data-f="' + name + '"><label for="f-' + name + '">' + label + opt + '</label>' + control + (o.help ? '<p class="help">' + o.help + '</p>' : '') + '</div>';
  }
  function input(name, attrs) { return '<input class="in" id="f-' + name + '" name="' + name + '" ' + (attrs || '') + '>'; }
  function select(name, opts, ph) { return '<select class="in" id="f-' + name + '" name="' + name + '"><option value="">' + ph + '</option>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('') + '</select>'; }
  function radios(name, opts, cls) { return '<div class="pick ' + (cls || '') + '">' + opts.map(function (o) { return '<label><input type="radio" name="' + name + '" value="' + esc(o[0]) + '"' + (o[2] ? ' checked' : '') + '><span>' + esc(o[1]) + '</span></label>'; }).join('') + '</div>'; }
  function pairs(list) { return list.map(function (x) { return [x[0], L(x[2], x[1])]; }); }
  function paint(f) { Array.prototype.forEach.call(f.querySelectorAll('.pick label'), function (l) { l.classList.toggle('on', l.querySelector('input').checked); }); }
  function data(f) { var o = {}; Array.prototype.forEach.call(f.elements, function (x) { if (!x.name) return; if (x.type === 'radio') { if (x.checked) o[x.name] = x.value; } else if (x.type === 'checkbox') o[x.name] = x.checked; else o[x.name] = x.value; }); return o; }
  function clearErr(f) { Array.prototype.forEach.call(f.querySelectorAll('.err, .msg'), function (x) { x.remove(); }); Array.prototype.forEach.call(f.querySelectorAll('.bad-f'), function (x) { x.classList.remove('bad-f'); }); }
  function showErr(f, e) {
    clearErr(f); var box = e.field && f.querySelector('[data-f="' + e.field + '"]'), p = document.createElement('p'); p.setAttribute('role', 'alert'); p.textContent = e.message;
    if (box) { p.className = 'err'; box.classList.add('bad-f'); box.appendChild(p); var c = box.querySelector('input,select,textarea'); if (c) c.focus({ preventScroll: true }); box.scrollIntoView({ block: 'center' }); }
    else { p.className = 'msg'; f.insertBefore(p, f.lastElementChild); }
  }
  function wire(f, send) {
    var id = nonce(); f.noValidate = true;
    f.addEventListener('change', function () { paint(f); });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault(); clearErr(f); var b = f.querySelector('button[type=submit]'); b.disabled = true;
      var d = data(f); d.nonce = id; d.key = key; d.kiosk = kiosk;
      send(d).catch(function (e) { b.disabled = false; showErr(f, e && e.message ? e : { message: String(e) }); });
    });
  }
  function personFields(o) {
    return field('name', L('Buong pangalan', 'Full name'), input('name', 'autocomplete="' + (kiosk ? 'off' : 'name') + '" maxlength="120"')) +
      (o.sex ? field('sex', L('Kasarian', 'Sex'), radios('sex', [['Female', L('Babae', 'Female')], ['Male', L('Lalaki', 'Male')]], 'slim'), { group: 1 }) : '') +
      field('client_type', L('Ako po ay', 'I am a'), radios('client_type', pairs(cfg.client_types)), { group: 1 }) +
      '<div class="two">' + field('municipality', L('Lungsod o bayan', 'City or municipality'), select('municipality', cfg.municipalities.map(function (m) { return [m, m === 'Outside Batangas' ? L('Labas ng Batangas', m) : m]; }), L('Piliin', 'Choose'))) +
      field('barangay', 'Barangay', input('barangay', 'maxlength="80" autocomplete="off"'), { optional: 1 }) + '</div>' +
      field('contact', L('Numero ng cellphone', 'Mobile number'), input('contact', 'type="tel" inputmode="tel" maxlength="40" autocomplete="' + (kiosk ? 'off' : 'tel') + '"'), { optional: !o.contact });
  }
  function consent() {
    return '<div class="f" data-f="consent"><label class="check"><input type="checkbox" name="consent"><span>' + L('Pumapayag akong kunin at gamitin ng DAR Batangas ang impormasyong ito para lang sa aking pagbisita o request at sa mga ulat ng opisina, ayon sa Data Privacy Act of 2012 (RA 10173).', 'I agree that DAR Batangas may collect and use this information only for my visit or request and for office reports, under the Data Privacy Act of 2012 (RA 10173).') + '</span></label></div>';
  }
  function serviceInfo(f, reqOnly) {
    var s = f.querySelector('[name=service_id]'), box = f.querySelector('#svc-info');
    function show() { var v = cfg.services.filter(function (x) { return String(x.id) === s.value; })[0]; box.innerHTML = v && (v.requirements || (reqOnly && v.days)) ? '<div class="note">' + (v.requirements ? '<b>' + L('Mga kailangang dalhin', 'What to bring') + '</b>\n' + esc(v.requirements) : '') + (reqOnly && v.days ? (v.requirements ? '\n\n' : '') + L('Target na tapos: ', 'Target: ') + v.days + L(' araw ng trabaho', ' working days') : '') + '</div>' : ''; }
    f.addEventListener('change', show); show();
  }
  function serviceField(list) { return field('service_id', L('Anong serbisyo ang kailangan?', 'Which service do you need?'), select('service_id', list.map(function (s) { return [s.id, L(s.tl, s.en)]; }), L('Piliin ang serbisyo', 'Choose a service'))) + '<div id="svc-info"></div>'; }

  // ---------------------------------------------------------------- pages
  var pages = {};
  pages.home = function () {
    app.className = 'wide';
    var here = !!key, mine = !kiosk && mem.get('ticket'), item = function (v, ic, b, s) { return '<li><button type="button" data-go="' + v + '"><span class="sq">' + icon(ic) + '</span><span><b>' + b + '</b><small>' + s + '</small></span></button></li>'; };
    app.innerHTML = '<h1>' + L('Ano po ang sadya ninyo?', 'What can we help you with?') + '</h1><div id="mine"></div><ul class="board rays">' +
      (here ? item('checkin', 'num', L('Kumuha ng numero', 'Get a number'), L('Magparehistro at pumila para sa serbisyo', 'Sign in and join the line')) : item('checkin', 'cal', L('Magparehistro bago pumunta', 'Register before you visit'), L('Para mabilis ang pagkuha ng numero sa opisina', 'So you can get your number faster at the office'))) +
      item('request', 'file', L('Mag-file ng request', 'File a request'), L('CLOA, sertipikasyon, kopya ng dokumento at iba pa', 'CLOA records, certifications, document copies and more')) +
      item('track', 'find', L('Tingnan ang status ng request', 'Check a request'), L('Gamitin ang tracking number ninyo', 'Use your tracking number')) +
      item('feedback', 'face', L('Sagutan ang survey', 'Answer the survey'), L('Sabihin kung kumusta ang serbisyo namin', 'Tell us how we served you')) + '</ul>' +
      (kiosk ? '' : '<p class="office"><strong>' + esc(cfg.office.name) + '</strong>' + [cfg.office.address, cfg.office.hours, cfg.office.contact].filter(Boolean).map(function (x) { return '<br>' + esc(x); }).join('') + '</p>');
    if (mine) api('GET', 'ticket/' + mine).then(function (t) {
      var m = document.getElementById('mine'); if (!m || (t.status !== 'registered' && t.visit_date !== cfg.today)) return; if (['cancelled', 'no_show'].indexOf(t.status) >= 0) return;
      m.innerHTML = '<button type="button" class="mine" data-go="ticket" data-arg="' + esc(t.code) + '"><b>' + esc(t.number || t.code) + '</b><span>' + (t.number ? L('Ang numero ninyo ngayon. Pindutin para tingnan.', 'Your number today. Tap to view.') : L('Ang rehistro ninyo para sa ', 'Your registration for ') + day(t.visit_date)) + '</span></button>';
    }).catch(function () {});
  };

  pages.checkin = function () {
    app.className = ''; var here = !!key;
    var saved = !kiosk && here && mem.get('ticket');
    app.innerHTML = backBtn() + '<h1>' + (here ? L('Kumuha ng numero', 'Get a number') : L('Magparehistro bago pumunta', 'Register before you visit')) + '</h1>' +
      (here ? '<div class="acts" style="margin-top:14px"><button type="button" class="btn line" id="have">' + L('May code na ako mula sa pagrehistro sa bahay', 'I already have a code from registering at home') + '</button></div><form id="arr" hidden><div class="sec">' + field('code', L('Code ng rehistro', 'Registration code'), input('code', 'maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false"')) + '<button class="btn full" type="submit">' + L('Nandito na ako', 'I am here') + '</button></div></form>'
        : '<p class="lead">' + L('Makukuha ninyo ang numero pagdating sa opisina. Hindi nito nirereserba ang oras.', 'You will get your number when you arrive at the office. This does not reserve a time.') + '</p>') +
      '<form id="reg"><div class="sec">' + serviceField(cfg.services) + field('purpose', L('Dagdag na detalye ng sadya', 'More about your visit'), input('purpose', 'maxlength="300" autocomplete="off"'), { optional: 1 }) +
      (here ? '' : field('visit_date', L('Araw ng pagbisita', 'Day of visit'), input('visit_date', 'type="date" min="' + cfg.today + '"'), { help: L('Lunes hanggang Biyernes', 'Monday to Friday') })) + '</div>' +
      '<div class="sec">' + personFields({ sex: 1 }) + field('priority', L('Kasama po ba kayo sa priority?', 'Are you in a priority group?'), radios('priority', [['', L('Hindi', 'No'), 1]].concat(pairs(cfg.priorities))), { group: 1 }) + '</div>' + consent() +
      '<button class="btn full" type="submit">' + (here ? L('Kunin ang numero', 'Get my number') : L('Magparehistro', 'Register')) + '</button></form>';
    var f = document.getElementById('reg'); paint(f); serviceInfo(f);
    wire(f, function (d) { return api('POST', 'checkin', d).then(function (t) { if (!kiosk) mem.set('ticket', t.code); go('ticket', t.code, true); }); });
    var h = document.getElementById('have');
    if (h) {
      var a = document.getElementById('arr'), c = a.querySelector('[name=code]'); c.classList.add('code-in');
      h.onclick = function () { a.hidden = !a.hidden; f.hidden = !a.hidden; h.textContent = a.hidden ? L('May code na ako mula sa pagrehistro sa bahay', 'I already have a code from registering at home') : L('Wala akong code. Kukuha ako ng bagong numero.', 'I have no code. I will get a new number.'); if (!a.hidden) c.focus(); };
      wire(a, function (d) { return api('POST', 'arrive', d).then(function (t) { if (!kiosk) mem.set('ticket', t.code); go('ticket', t.code, true); }); });
      if (saved) api('GET', 'ticket/' + saved).then(function (t) { if (t.status === 'registered' && document.body.contains(h) && a.hidden) { h.onclick(); c.value = t.code; } }).catch(function () {});
    }
  };

  var last = null;
  pages.ticket = function () {
    app.className = ''; last = null;
    app.innerHTML = '<p class="lead">' + L('Binubuksan ang numero…', 'Opening your number…') + '</p>'; load();
    if (!kiosk) timer = setInterval(load, 5000);
    function load() {
      var code = arg;
      api('GET', 'ticket/' + encodeURIComponent(code)).then(function (t) {
        if (view !== 'ticket' || arg !== code) return; var sig = [t.status, t.ahead, t.window, t.call_count, t.feedback_given, t.number, lang].join('|'); if (sig === last) return;
        var first = last === null; last = sig; draw(t); if (!first && t.status === 'serving' && navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]);
      }).catch(function (e) { if (last === null && view === 'ticket') app.innerHTML = backBtn() + '<p class="msg" role="alert">' + esc(e.message) + '</p>'; });
    }
    function draw(t) {
      var num = '<div class="plate"><div class="num' + (t.number ? '' : ' codey') + '">' + esc(t.number || t.code) + '</div><div class="what">' + esc(L(t.service_tl, t.service)) + '<br>' + esc(t.section) + '</div></div>', top, below = '', acts = '';
      if (t.status === 'registered') {
        top = L('Nakarehistro na kayo. Ito ang code ninyo.', 'You are registered. This is your code.');
        below = '<p class="ahead">' + day(t.visit_date, 1) + '</p><p class="lead center" style="margin-left:auto;margin-right:auto">' + L('Pagdating sa opisina, i-scan ang QR code sa pasukan o ibigay ang code sa guard o kawani. Saka ninyo makukuha ang numero.', 'When you arrive, scan the QR code at the entrance or give this code to the staff. You will then get your number.') + '</p>';
        if (key) acts = '<button class="btn" id="now">' + L('Nandito na ako', 'I am here') + '</button>';
      } else if (t.status === 'waiting') {
        top = L('Ang numero ninyo', 'Your number');
        below = '<p class="ahead">' + (t.ahead === 0 ? L('Kayo na po ang susunod.', 'You are next.') : t.ahead + L(' ang nauuna sa inyo', t.ahead === 1 ? ' person is ahead of you' : ' people are ahead of you')) + '</p>' + (t.priority ? '<p class="center">' + L('Kasama kayo sa priority.', 'You are in the priority line.') + '</p>' : '') + (kiosk ? '' : '<p class="lead center" style="margin-left:auto;margin-right:auto">' + L('Iwanang bukas ang page na ito. Magbabago ito kapag tinawag na kayo.', 'Keep this page open. It changes when you are called.') + '</p>');
      } else if (t.status === 'serving') top = L('Pumunta na po sa ', 'Please go to ') + esc(t.window);
      else if (t.status === 'no_show') { top = L('Tinawag na ang numero ninyo', 'Your number was already called'); below = '<p class="ahead">' + L('Lumapit po sa kawani para matawag muli.', 'Please approach the staff to be called again.') + '</p>'; }
      else if (t.status === 'cancelled') top = L('Kinansela na ang numerong ito', 'This number was cancelled');
      else { top = L('Tapos na po. Salamat!', 'All done. Thank you!'); if (!t.feedback_given) acts = '<button class="btn" data-go="feedback" data-arg="' + esc(t.code) + '">' + L('Sagutan ang maikling survey', 'Answer the short survey') + '</button>'; }
      var showQr = kiosk && t.status === 'waiting', qr = '/api/ticket/' + encodeURIComponent(t.code) + '/qr';
      if (kiosk) acts = '<button class="btn line" id="print">' + icon('print') + L('I-print', 'Print') + '</button><button class="btn" data-go="home">' + L('Tapos na', 'Done') + '</button>';
      else acts += '<button class="btn line" data-go="home">' + L('Bumalik sa simula', 'Back to start') + '</button>';
      app.innerHTML = '<section class="ticket rays' + (t.status === 'serving' ? ' called' : '') + '" aria-live="polite"><h1 class="label">' + top + '</h1>' + num + (showQr ? '<div class="follow"><img class="qr" src="' + qr + '" alt=""><span>' + L('I-scan ng cellphone para masubaybayan ang pila.', 'Scan with your phone to follow the line.') + '</span></div>' : '') + '</section>' + below + '<div class="acts">' + acts + '</div>' +
        '<div class="slip">' + esc(cfg.office.name) + '<b>' + esc(t.number || t.code) + '</b>' + esc(L(t.service_tl, t.service)) + '<br>' + esc(t.section) + '<br>' + (t.time_in ? day(t.time_in) + ', ' + clock(t.time_in) : day(t.visit_date)) + '<br><img src="' + qr + '" alt=""></div>';
      var p = document.getElementById('print'); if (p) p.onclick = function () { window.print(); };
      var n = document.getElementById('now'); if (n) n.onclick = function () { n.disabled = true; api('POST', 'arrive', { code: t.code, key: key }).then(function () { last = null; load(); }).catch(function (e) { alert(e.message); n.disabled = false; }); };
    }
    pages.ticket.reload = function () { last = null; load(); };
  };

  pages.request = function () {
    app.className = '';
    app.innerHTML = backBtn() + '<h1>' + L('Mag-file ng request', 'File a request') + '</h1><p class="lead">' + L('Bibigyan kayo ng tracking number para malaman ang status kahit nasa bahay.', 'You will get a tracking number so you can check the status from home.') + '</p><form><div class="sec">' + serviceField(cfg.services.filter(function (s) { return s.requestable; })) +
      field('details', L('Ano po ang kailangan ninyo?', 'What do you need?'), '<textarea class="in" id="f-details" name="details" maxlength="1500"></textarea>', { help: L('Isulat ang numero ng titulo o CLOA, lokasyon ng lote, at pangalan ng may-ari kung mayroon.', 'Write the title or CLOA number, lot location and name of the owner if you have them.') }) + '</div><div class="sec">' + personFields({ contact: 1 }) + field('email', 'Email', input('email', 'type="email" maxlength="120" autocomplete="' + (kiosk ? 'off' : 'email') + '"'), { optional: 1 }) + '</div>' + consent() + '<button class="btn full" type="submit">' + L('I-file ang request', 'File the request') + '</button></form>';
    var f = app.querySelector('form'); serviceInfo(f, true);
    wire(f, function (d) { return api('POST', 'requests', d).then(function (r) {
      if (!kiosk) mem.set('track', r.code); go('filed', r);
    }); });
  };

  pages.filed = function () {
    var r = arg; app.className = '';
    app.innerHTML = '<section class="ticket rays"><h1 class="label">' + L('Natanggap na ang request ninyo', 'We received your request') + '</h1><div class="plate"><div class="what">Tracking number</div><div class="num codey" style="font-size:clamp(30px,9.4vw,66px)">' + esc(r.code) + '</div><div class="what">' + esc(L(r.service_tl, r.service)) + '</div></div></section><p class="ahead">' + L('Isulat o kunan ng litrato ang tracking number.', 'Write down or take a photo of the tracking number.') + '</p>' + (r.due_date ? '<p class="center">' + L('Target na tapos: ', 'Target date: ') + day(r.due_date) + '</p>' : '') + '<div class="acts"><button class="btn line" data-go="track" data-arg="' + esc(r.code) + '">' + L('Tingnan ang status', 'Check the status') + '</button><button class="btn" data-go="home">' + L('Tapos na', 'Done') + '</button></div>';
  };

  pages.track = function () {
    app.className = '';
    app.innerHTML = backBtn() + '<h1>' + L('Status ng request', 'Check a request') + '</h1><form><div class="sec">' + field('code', 'Tracking number', input('code', 'placeholder="DAR-XXXXX-XXXXX" maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false"')) + '<button class="btn full" type="submit">' + L('Tingnan', 'Check') + '</button></div></form><div id="out"></div>';
    var f = app.querySelector('form'), c = f.querySelector('[name=code]'); c.classList.add('code-in'); c.value = arg || (!kiosk && mem.get('track')) || '';
    wire(f, function (d) { return api('POST', 'track', { code: d.code }).then(show, function (e) { document.getElementById('out').innerHTML = ''; e.field = 'code'; throw e; }).then(function () { f.querySelector('button').disabled = false; }); });
    if (arg) f.requestSubmit ? f.requestSubmit() : f.querySelector('button').click();
    function show(r) {
      var nm = function (k) { var s = cfg.statuses.filter(function (x) { return x[0] === k; })[0]; return s ? L(s[2], s[1]) : k; };
      if (!kiosk) mem.set('track', r.code);
      document.getElementById('out').innerHTML = '<section class="result" aria-live="polite"><div class="state ' + r.status + '"><b>' + esc(nm(r.status)) + '</b>' + esc(L(r.service_tl, r.service)) + '</div><div class="sec"><dl><dt>Tracking number</dt><dd>' + esc(r.code) + '</dd><dt>' + L('Kliyente', 'Client') + '</dt><dd>' + esc(r.initials) + '</dd><dt>' + L('Na-file', 'Filed') + '</dt><dd>' + day(r.filed_at) + '</dd>' + (r.due_date ? '<dt>' + L('Target na tapos', 'Target date') + '</dt><dd>' + day(r.due_date) + '</dd>' : '') + '<dt>' + L('Opisina', 'Section') + '</dt><dd>' + esc(r.section) + '</dd></dl><ul class="hist">' + r.events.map(function (e) { return '<li><b>' + esc(nm(e.status)) + '</b><time>' + day(e.at) + ', ' + clock(e.at) + '</time>' + (e.note ? '<p>' + esc(e.note) + '</p>' : '') + '</li>'; }).join('') + '</ul></div></section>';
    }
  };

  // ---------------------------------------------------------------- survey, one question on each screen
  var FACE = { 5: 'M14 25c2.600 4 6 5.500 10 5.500s7.400-1.500 10-5.500z', 4: 'M15 27c2.500 3 5.500 4.200 9 4.200s6.500-1.200 9-4.200', 3: 'M16 29h16', 2: 'M16 31c2.200-2.400 5-3.500 8-3.500s5.800 1.100 8 3.500', 1: 'M15 33c2.200-4 5.200-5.500 9-5.500s6.800 1.500 9 5.500' }, FC = { 5: '#8FD19E', 4: '#C5E6A6', 3: '#FCE38A', 2: '#F9C08A', 1: '#F2A097' };
  function face(v) { return v ? '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" fill="' + FC[v] + '" stroke="#0E2017" stroke-width="2.500"/><circle cx="17" cy="18" r="2.600"/><circle cx="31" cy="18" r="2.600"/><path d="' + FACE[v] + '" fill="' + (v === 5 ? '#0E2017' : 'none') + '" stroke="#0E2017" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''; }
  var sv = null;
  pages.feedback = function (keep) {
    app.className = ''; if (!keep || !sv) sv = { step: 0, a: {}, nonce: nonce(), visit: arg };
    var C = cfg.csm, steps = function () { var q = [C.cc[0]]; if (sv.a.cc1 !== 4) q.push(C.cc[1], C.cc[2]); return q.map(function (x) { return { k: x.key, q: L(x.tl, x.en), o: x.options.filter(function (o) { return o[1] !== 'N/A' || x.key !== 'cc1'; }) }; }).concat(C.sqd.map(function (s) { return { k: s[0], q: L(s[3], s[2]), o: C.scale, f: 1 }; })); };
    draw();
    function head() { var n = steps().length + 2; return '<button type="button" class="back" id="prev">' + icon('back') + L('Bumalik', 'Back') + '</button><div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + sv.step + '"><i style="width:' + Math.round(sv.step / (n - 1) * 100) + '%"></i></div>'; }
    function prev() { document.getElementById('prev').onclick = function () { if (sv.step === 0) go('home'); else { sv.step--; draw(); } }; }
    function draw() {
      var S = steps(); window.scrollTo(0, 0);
      if (sv.step === 0) {
        app.innerHTML = head() + '<h1>' + L('Kumusta po ang serbisyo namin?', 'How did we serve you?') + '</h1><p class="lead">' + L('Mga dalawang minuto lang. Hindi kailangan ang pangalan.', 'This takes about two minutes. No name is needed.') + '</p><form><div class="sec">' + (sv.visit ? '' : serviceField(cfg.services)) +
          field('client_type', L('Uri ng kliyente', 'Client type'), radios('client_type', pairs(C.clients)), { group: 1 }) + field('sex', L('Kasarian', 'Sex'), radios('sex', [['Female', L('Babae', 'Female')], ['Male', L('Lalaki', 'Male')]], 'slim'), { group: 1, optional: 1 }) +
          '<div class="two">' + field('age', L('Edad', 'Age'), input('age', 'type="number" inputmode="numeric" min="1" max="120"'), { optional: 1 }) + field('region', L('Rehiyon ng tirahan', 'Region of residence'), select('region', C.regions.map(function (r) { return [r, r]; }), L('Piliin', 'Choose')), { optional: 1 }) + '</div></div><button class="btn full" type="submit">' + L('Simulan ang survey', 'Start the survey') + '</button></form>';
        var f = app.querySelector('form'); if (!sv.d) f.querySelector('[name=region]').value = C.regions[0]; else restore(f, sv.d);
        wire(f, function (d) {
          if (!sv.visit && !d.service_id) return Promise.reject({ message: L('Piliin ang serbisyong natanggap.', 'Choose the service you received.'), field: 'service_id' });
          if (!d.client_type) return Promise.reject({ message: L('Piliin kung anong uri ng kliyente.', 'Choose the client type.'), field: 'client_type' });
          if (d.age && !(+d.age >= 1 && +d.age <= 120)) return Promise.reject({ message: L('Ilagay ang tamang edad, o iwanang blangko.', 'Enter a valid age, or leave it blank.'), field: 'age' });
          sv.d = snapshot(f); sv.info = d; sv.step = 1; draw(); return Promise.resolve();
        });
        return prev();
      }
      if (sv.step <= S.length) {
        var q = S[sv.step - 1];
        app.innerHTML = head() + '<h1 class="ask" tabindex="-1">' + esc(q.q) + '</h1><div class="ans">' + q.o.map(function (o) { return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (sv.a[q.k] === o[0]) + '">' + (q.f ? face(o[0]) : '') + '<span>' + esc(L(o[2], o[1])) + '</span></button>'; }).join('') + '</div>';
        app.querySelector('h1').focus({ preventScroll: true });
        app.querySelector('.ans').onclick = function (e) { var b = e.target.closest('[data-v]'); if (!b) return; sv.a[q.k] = +b.dataset.v; sv.step++; draw(); };
        return prev();
      }
      app.innerHTML = head() + '<h1>' + L('May mungkahi po ba kayo?', 'Any suggestions?') + '</h1><form><div class="sec">' + field('suggestion', L('Paano pa namin mapapaganda ang serbisyo?', 'How can we improve our services?'), '<textarea class="in" id="f-suggestion" name="suggestion" maxlength="1000"></textarea>', { optional: 1 }) + field('email', 'Email', input('email', 'type="email" maxlength="120" autocomplete="off"'), { optional: 1 }) + '</div><button class="btn full" type="submit">' + L('Ipasa ang survey', 'Send the survey') + '</button></form>';
      wire(app.querySelector('form'), function (d) {
        var b = { nonce: sv.nonce, key: key, visit_code: sv.visit || undefined, service_id: sv.info.service_id, client_type: sv.info.client_type, sex: sv.info.sex, age: sv.info.age, region: sv.info.region, suggestion: d.suggestion, email: d.email };
        Object.keys(sv.a).forEach(function (k) { b[k] = sv.a[k]; });
        return api('POST', 'feedback', b).then(function () { sv = null; go('thanks'); });
      });
      prev();
    }
  };

  pages.thanks = function () {
    app.className = ''; app.innerHTML = '<section class="ticket rays"><div class="plate" style="padding:34px 20px"><div style="width:110px;margin:0 auto 12px">' + face(5) + '</div><h1>' + L('Maraming salamat po!', 'Thank you!') + '</h1><p class="what">' + L('Natanggap na ang sagot ninyo.', 'We received your answers.') + '</p></div></section><div class="acts"><button class="btn" data-go="home">' + L('Tapos na', 'Done') + '</button></div>';
  };

  function render(keep) {
    clearInterval(timer); timer = null; document.documentElement.lang = lang === 'en' ? 'en' : 'fil';
    Array.prototype.forEach.call(document.querySelectorAll('.lang button'), function (b) { b.setAttribute('aria-pressed', b.dataset.lang === lang); });
    document.getElementById('tag').textContent = L('Serbisyo para sa kliyente', 'Client services'); document.getElementById('office').textContent = cfg.office.name; document.title = cfg.office.name + ' ' + L('Serbisyo para sa kliyente', 'Client Services');
    pages[view](keep === true);
  }

  // ---------------------------------------------------------------- tablet: clear the screen when a client walks away
  if (kiosk) {
    var idle = Date.now(), box = null;
    ['pointerdown', 'keydown', 'input', 'scroll'].forEach(function (e) { document.addEventListener(e, function () { idle = Date.now(); if (box) { box.remove(); box = null; } }, true); });
    setInterval(function () {
      var s = (Date.now() - idle) / 1000; if (view === 'home') { if (lang !== 'tl' && s > 60) { lang = 'tl'; render(); } return; }
      if (s > 75 || ((view === 'ticket' || view === 'thanks') && s > 25)) { if (box) { box.remove(); box = null; } lang = 'tl'; sv = null; go('home'); }
      else if (s > 60 && !box) { box = document.createElement('div'); box.className = 'still'; box.innerHTML = '<div role="alertdialog"><h1>' + L('Nandiyan pa po ba kayo?', 'Are you still there?') + '</h1><p class="lead">' + L('Pindutin ang screen para magpatuloy.', 'Touch the screen to continue.') + '</p></div>'; document.body.appendChild(box); }
    }, 1000);
  }

  function start() {
    api('GET', 'config').then(function (c) { cfg = c; if (!kiosk) fromUrl(); render(); })
      .catch(function (e) { app.innerHTML = '<p class="msg" role="alert">' + esc(e.message) + '</p><button class="btn" id="again">' + L('Subukan muli', 'Try again') + '</button>'; document.getElementById('again').onclick = start; });
  }
  start();
  // keep "today" right on a tablet that stays on overnight
  setInterval(function () { if (view === 'home') api('GET', 'config').then(function (c) { cfg = c; }).catch(function () {}); }, 15 * 60 * 1000);
})();
