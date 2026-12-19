// Two AI helpers, both off until asked for. Summarize puts a story in three points. Left out hides stories the reader
// described in their own words (Settings). functions/ai.js answers; the apps do the same on the device (Assist.swift).
// Uses reader.js's entries, current and restory.
function askAI(body) {
  return fetch('/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
}

function mountSummary(box, body, e) {
  var wrap = el('div', 'brief'), btn = el('button', 'chip', 'Summarize'), out = el('div');
  btn.type = 'button'; out.setAttribute('aria-live', 'polite');
  wrap.appendChild(btn); wrap.appendChild(out); box.insertBefore(wrap, body);
  function long() { return body.textContent.trim().split(/\s+/).length >= 120; }   // a blurb is already short
  wrap.hidden = !long();
  new MutationObserver(function () { wrap.hidden = !long(); }).observe(body, { childList: true });   // the full text lands later
  btn.onclick = function () {
    btn.disabled = true; btn.textContent = 'Summarizing\u2026'; out.textContent = '';
    askAI({ job: 'summary', title: e.title, text: body.textContent.replace(/\s+/g, ' ').trim().slice(0, 12000) }).then(function (d) {
      if (!d) { btn.disabled = false; btn.textContent = 'Summarize'; out.className = 'sorry'; out.appendChild(el('p', 'note', 'No summary this time. Try again later.')); return; }
      btn.remove(); out.className = 'points';
      out.appendChild(el('h3', '', 'In short'));
      var ul = out.appendChild(el('ul')); d.points.forEach(function (p) { ul.appendChild(el('li', '', p)); });
      out.appendChild(el('p', 'note', 'Written by AI from this story. Check the story itself.'));
    });
  };
}

var Sift = (function () {
  var KEY = 'bugle.sift', BATCH = 40, MOST = 240, s = { rule: '', seen: {} }, busy = false;
  try { s = JSON.parse(localStorage.getItem(KEY)) || s; } catch (e) {}
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function hides(e) { return !!s.rule && s.seen[e.title] === 1; }
  function count() { return entries.filter(hides).length; }
  // New headlines only, newest first; each is asked about once per wording and remembered while it is in the feeds.
  async function run() {
    if (!s.rule || busy || !entries.length) return;
    busy = true;
    var rule = s.rule, live = {}, fresh = [];
    entries.forEach(function (e) { if (!e.audio) live[e.title] = 1; });
    Object.keys(s.seen).forEach(function (t) { if (!live[t]) delete s.seen[t]; });
    entries.slice().sort(function (a, b) { return b.date - a.date; }).forEach(function (e) { if (!e.audio && !(e.title in s.seen) && fresh.indexOf(e.title) < 0 && fresh.length < MOST) fresh.push(e.title); });
    for (var i = 0; i < fresh.length; i += BATCH) {
      var part = fresh.slice(i, i + BATCH), d = await askAI({ job: 'sift', rule: rule, titles: part });
      if (!d || s.rule !== rule) break;   // no answer: these headlines stay, and the next refresh asks again
      part.forEach(function (t, n) { s.seen[t] = d.hide.indexOf(n) >= 0 ? 1 : 0; });
      keep(); restory(); note();
    }
    busy = false;
    if (s.rule !== rule) run();
  }
  function note() {
    var n = document.getElementById('sift-note'), c = count();
    if (n) n.textContent = !s.rule ? 'Say what you would rather not read. AI checks each new headline and leaves those stories out.' : c ? c + ' stories left out' : 'Nothing left out yet.';
  }
  function set(rule) {
    rule = rule.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (rule === s.rule) return;
    s = { rule: rule, seen: {} }; keep(); restory(); note(); run();
  }
  var input = document.getElementById('sift');
  input.value = s.rule; input.onchange = function () { set(input.value); };
  note();
  return { hides: hides, run: run, note: note };
})();
restory(); Sift.run();
