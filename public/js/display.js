'use strict';
/* Waiting area screen. Shows numbers only, never names. */
(function () {
  var $ = function (i) { return document.getElementById(i); }, seen = null, offset = 0, audio = null, sound = false, queue = [], talking = false, hot = {};
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function tick() { // the server sends the office time; only the minutes between two updates are counted here
    var d = new Date(Date.now() + offset), h = d.getUTCHours();
    $('clock').innerHTML = (h % 12 || 12) + ':' + ('0' + d.getUTCMinutes()).slice(-2) + ' ' + (h < 12 ? 'AM' : 'PM') + '<small>' + d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) + '</small>';
  }
  function chime() { [[659, 0], [523, .35]].forEach(function (n) { var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + n[1]; o.frequency.value = n[0]; o.connect(g); g.connect(audio.destination); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.4, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .6); o.start(t); o.stop(t + .65); }); }
  function speak() {
    if (talking || !queue.length || !sound) return; talking = true; var s = queue.shift(); chime();
    var done = function () { if (!talking) return; talking = false; clearTimeout(guard); setTimeout(speak, 500); }, guard = setTimeout(done, 12000);
    setTimeout(function () {
      if (!window.speechSynthesis) return done();
      var p = s.number.split('-'), n = String(+p[1]), u = new SpeechSynthesisUtterance('Number ' + p[0].split('').join(' ') + ', ' + n + '. Please proceed to ' + s.window + '.');
      var v = speechSynthesis.getVoices(), pick = v.filter(function (x) { return /en[-_]PH/i.test(x.lang); })[0] || v.filter(function (x) { return /^en/i.test(x.lang); })[0]; if (pick) u.voice = pick;
      u.lang = pick ? pick.lang : 'en-US'; u.rate = .88; u.onend = done; u.onerror = done; speechSynthesis.speak(u);
    }, 1000);
  }
  $('sound').onclick = function () { audio = new (window.AudioContext || window.webkitAudioContext)(); sound = true; chime(); if (window.speechSynthesis) speechSynthesis.getVoices(); $('sound').hidden = true; };
  function load() {
    fetch('/api/display').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      $('off').hidden = true; offset = Date.parse(d.time.replace(' ', 'T') + 'Z') - Date.now(); tick(); $('office').textContent = d.office; $('hours').textContent = d.hours;
      var now = {}; d.serving.forEach(function (s) { var k = s.id + ':' + s.call_count + ':' + s.window; now[k] = 1; if (seen && !seen[k]) { queue.push(s); hot[k] = Date.now() + 12000; } }); seen = now; speak();
      var n = d.serving.length, html = d.serving.map(function (s) { return '<div class="w' + (hot[s.id + ':' + s.call_count + ':' + s.window] > Date.now() ? ' new' : '') + '"><div class="win">' + esc(s.window) + '<small>' + esc(s.section) + '</small></div><div class="n">' + esc(s.number) + '</div></div>'; }).join('') || '<div class="none">Maghintay po sa inyong numero<small>Please wait for your number</small></div>';
      if ($('now').dataset.h !== html) { $('now').innerHTML = html; $('now').dataset.h = html; } $('now').className = n > 3 ? 'many' : n === 3 ? 'three' : n === 1 ? 'one' : '';
      var show = d.waiting.slice(0, 12); $('wait').innerHTML = show.map(function (w) { return '<li' + (w.priority ? ' class="p"' : '') + '>' + esc(w.number) + '</li>'; }).join('');
      $('more').textContent = d.waiting_total > show.length ? '+' + (d.waiting_total - show.length) + ' pa / more' : d.waiting_total ? '' : 'Walang naghihintay / No one waiting';
    }).catch(function () { $('off').hidden = false; });
  }
  load(); setInterval(load, 2500); setInterval(tick, 1000);
})();
