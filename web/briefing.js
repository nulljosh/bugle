// The Briefing: today's five biggest stories, numbered, each with its first line, and how long they take to read. Listen
// reads it top to bottom with the browser's voice. Same picks and rules as BriefingView.swift. Uses reader.js's
// stories, open and el, and the Now Playing sheet's styles.
// A sentence ends at . ! or ? after a lowercase letter or digit, so "B.C." and "U.S." do not cut it short.
function firstLine(text, title) {
  text = (text || '').replace(/\s+/g, ' ').replace(/^Photograph:.*$/, '').trim();
  while (title && text.indexOf(title) === 0) text = text.slice(title.length).trim();   // some feeds open with the headline again   // the Guardian sends only a photo credit
  var m = /[a-z0-9)\u201D\u2019][.!?](?=\s|$)/.exec(text), line = m ? text.slice(0, m.index + 2) : text;
  return line.length > 160 ? line.slice(0, 157) + '\u2026' : line;
}
function plain(html) { return new DOMParser().parseFromString((html || '').replace(/<(?=\/?(p|div|br|li|h\d|fig\w+)\b)/gi, ' <'), 'text/html').body.textContent || ''; }

var Briefing = (function () {
  var box = null;
  function five() { return Coverage.today(stories).slice(0, 5); }
  function length(list) {   // "5 stories · 4 min"
    var words = list.reduce(function (n, st) { return n + (plain(st.lead.html).match(/\S+/g) || []).length; }, 0);
    return list.length + ' stories \u00B7 ' + Math.max(1, Math.ceil(words / 230)) + ' min';
  }
  function card() {   // Home's way in: the icon's blue and its bugle
    var li = el('li', 'brief-item'), b = li.appendChild(el('button', 'brief-card')), art = el('img');
    b.appendChild(el('b', '', 'Briefing')); b.appendChild(el('small', '', length(five())));
    art.src = 'horn.svg'; art.alt = ''; b.appendChild(art); b.onclick = show;
    return li;
  }
  function show() {
    var list = five();
    if (!box) { box = document.createElement('dialog'); box.className = 'np brief'; document.body.appendChild(box);
      box.addEventListener('click', function (ev) { if (ev.target === box) box.close(); });
      box.addEventListener('close', function () { if (window.speechSynthesis) speechSynthesis.cancel(); }); }
    box.innerHTML = '';
    var top = el('div', 'np-top'); top.appendChild(el('b', '', 'Briefing'));
    var acts = el('span', 'acts');
    if (window.speechSynthesis) {
      var say = el('button', 'done', 'Listen');
      say.onclick = function () {
        if (speechSynthesis.speaking) { speechSynthesis.cancel(); say.textContent = 'Listen'; return; }
        var u = new SpeechSynthesisUtterance(list.map(function (st, i) {
          return (i + 1) + '. ' + st.lead.source + '. ' + Headline.clean(st.lead.title, st.lead.source) + '. ' + firstLine(plain(st.lead.html), st.lead.title);
        }).join('\n'));
        u.onend = function () { say.textContent = 'Listen'; };
        speechSynthesis.speak(u); say.textContent = 'Stop';
      };
      acts.appendChild(say);
    }
    var done = el('button', 'done', 'Done'); done.onclick = function () { box.close(); }; acts.appendChild(done);
    top.appendChild(acts); box.appendChild(top);
    box.appendChild(el('div', 'np-label', length(list)));
    var ul = el('ul', 'np-q');
    list.forEach(function (st, i) {
      var li = el('li'), b = el('button', 'brief-row');
      b.appendChild(el('span', 'num', String(i + 1)));
      var t = el('span', 't'); t.appendChild(kicker(st.lead)); t.appendChild(el('b', '', Headline.clean(st.lead.title, st.lead.source)));
      var line = firstLine(plain(st.lead.html), st.lead.title); if (line) t.appendChild(el('small', '', line));
      b.appendChild(t); b.onclick = function () { box.close(); open(st.lead); };   // reader.js's open
      li.appendChild(b); ul.appendChild(li);
    });
    box.appendChild(ul);
    box.showModal();
  }
  return { show: show, card: card };
})();

// An episode in three points from the transcript its show shares; null when there is none or it did not work, and the
// caller falls back to the show notes. A long one is shortened in parts, then the parts' points together, like
// EpisodeAudio in Downloads.swift. `going` says whether anyone is still waiting. Uses assist.js's askAI.
async function episodeSummary(e, going) {
  if (!e.transcript) return null;
  var MOST = 12000, text = '', d;
  var ask = function (t) { return askAI({ job: 'summary', episode: true, title: Headline.clean(e.title, e.source), text: t }); };
  try { var r = await fetch('/feed?url=' + encodeURIComponent(e.transcript)); if (r.ok) text = transcriptText(await r.text()); } catch (err) {}
  if (text.split(' ').length < 120) return null;
  while (text.length > MOST) {
    var count = Math.ceil(text.length / MOST), size = Math.ceil(text.length / count), lines = [], done = 0;   // even parts, so the last is not a scrap
    if (count > 20) return null;   // ponytail: past about four hours of talk, which would use up the day's questions
    for (var i = 0; i < count; i++) {
      if (!going()) return null;
      d = await ask(text.slice(i * size, (i + 1) * size));
      if (d) { lines = lines.concat(d.points); done++; }
    }
    var shorter = lines.join('\n');
    if (done * 2 <= count || shorter.length >= text.length) return null;   // too much missing to call it the episode
    text = shorter;
  }
  if (!going()) return null;
  d = await ask(text);
  return d && d.points;
}

// The Podcasts list's Summarize button: the newest episode of five shows, each in three points. It works from the
// show's transcript when there is one, otherwise from the show notes. Same picks as DigestView in BriefingView.swift.
var Digest = (function () {
  var box = null, DAILY = 'bugle.digestDaily', DAY = 'bugle.digestDay', seen = '';   // seen: the day it last opened, kept here too in case storage is full
  function daily() { try { return localStorage.getItem(DAILY) === '1'; } catch (e) { return false; } }
  function due() {   // asked for every day, and not opened yet today
    var today = new Date().toDateString();
    try { return daily() && seen !== today && localStorage.getItem(DAY) !== today; } catch (e) { return false; }
  }
  function opened() { seen = new Date().toDateString(); try { localStorage.setItem(DAY, seen); } catch (e) {} }
  function auto(list) { if (due() && !document.querySelector('dialog[open]')) show(list); }
  function picks(list) {   // the newest episode of each show; the list comes newest first
    var shows = {};
    return list.filter(function (e) { return !shows[e.source] && (shows[e.source] = true); }).slice(0, 5);
  }
  async function show(list) {
    if (!box) { box = document.createElement('dialog'); box.className = 'np brief'; document.body.appendChild(box);
      box.addEventListener('click', function (ev) { if (ev.target === box) box.close(); }); }
    box.innerHTML = '';
    var top = el('div', 'np-top'), done = el('button', 'done', 'Done'), ul = el('ul', 'np-q'), waiting = [];
    done.onclick = function () { box.close(); };
    top.appendChild(el('b', '', 'In short')); top.appendChild(done); box.appendChild(top);
    picks(list).forEach(function (e) {
      var li = el('li'), b = el('button', 'brief-row'), t = el('span', 't'), title = Headline.clean(e.title, e.source);
      var text = plain((e.html || '').replace(/</g, ' <')).replace(/\s+/g, ' ').trim(), long = text.split(' ').length >= 120;   // a space, so paragraphs do not run together
      t.appendChild(kicker(e)); t.appendChild(el('b', '', title));
      var line = t.appendChild(el('small', '', long || e.transcript ? 'Summarizing\u2026' : text));   // already short: the notes themselves
      if (long || e.transcript) waiting.push({ e: e, title: title, text: text, long: long, t: t, line: line });
      b.appendChild(t); b.onclick = function () { box.close(); open(e); };   // reader.js's open
      li.appendChild(b); ul.appendChild(li);
    });
    box.appendChild(ul);
    box.appendChild(el('p', 'note', waiting.some(function (w) { return w.e.transcript; })
      ? 'From the transcript when a show shares one, otherwise from the show notes. AI shortens the long ones.'
      : 'From the show notes, not the audio. AI shortens the long ones.'));
    var every = el('ul', 'np-q'), pick = every.appendChild(el('li')).appendChild(el('label', 'brief-row')), tick = el('input');
    tick.type = 'checkbox'; tick.checked = daily();
    tick.onchange = function () { try { localStorage.setItem(DAILY, tick.checked ? '1' : ''); } catch (e) {} };
    pick.appendChild(el('span', 't', 'Summarize every day')); pick.appendChild(tick);
    every.style.marginTop = 'var(--sp-5)'; every.style.marginBottom = '0';
    box.appendChild(every);
    box.appendChild(el('p', 'note', 'Opens this by itself the first time you open Podcasts each day.'));
    box.showModal(); opened();
    var going = function () { return box.open && ul.isConnected; };
    for (var i = 0; i < waiting.length; i++) {   // one at a time; closing the sheet stops asking
      var w = waiting[i], points = await episodeSummary(w.e, going), spoken = !!points;
      if (!going()) return;
      if (!points && w.long) {
        var d = await askAI({ job: 'summary', title: w.title, text: w.text.slice(0, 12000) });
        points = d && d.points;
      }
      if (points) { w.line.remove(); points.forEach(function (p) { w.t.appendChild(el('small', '', p)); }); }
      else w.line.textContent = w.long || !w.text ? 'No summary this time. Try again later.' : w.text;
      if (spoken) w.t.appendChild(el('small', '', 'Written by AI from the transcript.'));
      if (!going()) return;
    }
  }
  return { show: show, picks: picks, auto: auto, due: due, opened: opened };
})();
