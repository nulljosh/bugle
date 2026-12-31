// Saved stories and reading history, kept whole (body included) in this browser, so a saved story opens offline.
// Saved and History sit at the top of Feeds, like the app. Mirrors Library.swift. Loads after rows.js.
// A saved story keeps its pictures (its thumbnail and the ones in its body) in the service worker's image cache,
// so it opens with them offline; unsaving drops them. The worker does the fetching (sw.js).
function keepImages(e, on) {
  var sw = navigator.serviceWorker && navigator.serviceWorker.controller;
  var urls = [e.image].concat(imageSrcs(e.html || '')).filter(function (u) { return /^https?:/.test(u || ''); });
  if (sw && urls.length) sw.postMessage({ images: urls, keep: on });
}

var Library = (function () {
  var KEY = 'coranto.library', CAP = 200, data = { saved: [], history: [] };
  try { data = JSON.parse(localStorage.getItem(KEY)) || data; } catch (e) {}
  var revive = function (e) { return Object.assign({}, e, { date: new Date(e.date) }); };
  data.saved = data.saved.map(revive); data.history = data.history.map(revive);
  var has = function (list, e) { return list.some(function (x) { return x.url === e.url; }); };
  // Stories cleared with Mark All Read: read, but kept out of History so Your Reading only counts what you opened.
  var cleared = {};
  try { (JSON.parse(localStorage.getItem('bugle.cleared')) || []).forEach(function (u) { cleared[u] = true; }); } catch (e) {}
  var write = function () { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} };
  return {
    saved: function () { return data.saved; },
    history: function () { return data.history; },
    isSaved: function (e) { return has(data.saved, e); },
    isRead: function (e) { return !!cleared[e.url] || has(data.history, e); },
    markAllRead: function (list) {
      if (Object.keys(cleared).length > 3000) cleared = {};   // ponytail: past 3000 keep only what is loaded now
      list.forEach(function (e) { cleared[e.url] = true; });
      try { localStorage.setItem('bugle.cleared', JSON.stringify(Object.keys(cleared))); } catch (e) {}
    },
    toggle: function (e) {
      var on = !has(data.saved, e);
      if (on) data.saved.unshift(e); else data.saved = data.saved.filter(function (x) { return x.url !== e.url; });
      write();
      keepImages(e, on);
      if (window.BugleAccount) BugleAccount.push();
    },
    markRead: function (e) {
      data.history = [e].concat(data.history.filter(function (x) { return x.url !== e.url; })).slice(0, CAP);
      write();
    },
    clearHistory: function () { data.history = []; write(); },
    // an account sync: stories saved or read elsewhere join the lists (account.js)
    merge: function (saved, history) {
      data.saved = data.saved.concat(saved.filter(function (e) { return !has(data.saved, e); }));
      data.history = data.history.concat(history.filter(function (e) { return !has(data.history, e); }))
        .sort(function (a, b) { return b.date - a.date; }).slice(0, CAP);
      write();
    }
  };
})();

// Topics you follow (chips on Home, one tap to read only them) and words or outlets you muted (gone from
// Home), Apple News and Ground News style. Mirrors Topics in Library.swift.
function wordList(KEY) {
  var list = [];
  try { list = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) {}
  var find = function (t) { t = t.toLowerCase(); return list.findIndex(function (x) { return x.toLowerCase() === t; }); };
  return {
    list: function () { return list; },
    has: function (t) { return find(t) >= 0; },
    toggle: function (t) {
      var i = find(t);
      if (i >= 0) list.splice(i, 1); else list.push(t);
      try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {}
      if (window.BugleAccount) BugleAccount.push();
    }
  };
}
var Topics = wordList('bugle.topics'), Muted = wordList('bugle.muted');

function renderMuted() {   // Settings: what you muted; swipe left to unmute
  var ul = document.getElementById('muted');
  ul.innerHTML = '';
  Muted.list().forEach(function (m) {
    var row = el('div', 'row');
    row.appendChild(el('span', 'txt', m));
    var li = el('li'); li.appendChild(row); ul.appendChild(li);
    swipeRemove(li, row, 'Unmute', function () { Muted.toggle(m); renderMuted(); restory(); });
  });
  if (!Muted.list().length) ul.appendChild(el('li', 'muted', 'Nothing muted.'));
}

function renderLibrary() {
  document.getElementById('saved-count').textContent = Library.saved().length || '';
  renderStories(document.getElementById('saved-list'), Library.saved(), open, false,
    'Tap Save on a story to keep it here. Saved stories open without a connection.');
  renderStories(document.getElementById('history-list'), Library.history(), open, false, 'Stories you open show up here.');
  document.getElementById('history-clear').hidden = !Library.history().length;
  var reading = document.getElementById('reading');   // Settings: how what you read leans
  reading.innerHTML = ''; reading.appendChild(Coverage.bar(Coverage.readingLean(Library.history())));
  document.getElementById('reading-note').textContent = Library.history().length
    ? 'From the last ' + (Library.history().length === 1 ? 'story' : Library.history().length + ' stories') + ' you opened, rated outlets only.' : 'Open a few stories to see how what you read leans.';
}

document.getElementById('save').onclick = function () {
  if (!current) return;
  Library.toggle(current);
  this.setAttribute('aria-pressed', String(Library.isSaved(current)));
  renderLibrary();
};
document.getElementById('history-clear').onclick = function () { if (!confirm(this.textContent + '?')) return; Library.clearHistory(); renderLibrary(); renderEntries(); };
renderLibrary();
renderMuted();
restory();   // reader.js drew Home before Topics and Muted existed

// Followed topics as chips under the search (tap to read only it, tap again for everything). Searching for a
// word that is not an outlet offers to follow it; searching anything offers to mute it. Same as the app.
// Uses reader.js's feeds and renderEntries.
function renderTopics() {
  var box = document.getElementById('topics'), input = document.getElementById('q');
  if (!box || !window.Topics) return;
  var raw = input.value.trim(), q = raw.toLowerCase();
  var at = box.scrollLeft, held = box.contains(document.activeElement) ? document.activeElement.textContent : null;   // redrawn in place: same scroll, same focus
  box.innerHTML = '';
  var unread = q === 'unread', un = el('button', 'chip', 'Unread');   // today's stories you have not opened
  un.setAttribute('aria-pressed', String(unread));
  un.onclick = function () { input.value = unread ? '' : 'Unread'; renderEntries(); };
  box.appendChild(un);
  // Ground News's collections: blindspots, what one side covers most, what both sides covered.
  Coverage.COLLECTIONS.forEach(function (c) {
    var on = c[0].toLowerCase() === q, chip = el('button', 'chip', c[0]);
    chip.setAttribute('aria-pressed', String(on));
    chip.onclick = function () { input.value = on ? '' : c[0]; renderEntries(); };
    box.appendChild(chip);
  });
  var blind = !!Coverage.collection(q) || unread;
  var pods = q === 'podcasts', pod = el('button', 'chip', 'Podcasts');   // episodes, newest first, apart from the news
  pod.setAttribute('aria-pressed', String(pods));
  pod.onclick = function () { input.value = pods ? '' : 'Podcasts'; renderEntries(); };
  box.appendChild(pod);
  var outlet = Coverage.OUTLETS[raw] || feeds.some(function (f) { return f.title.toLowerCase() === q; });
  if (raw && !outlet && !blind && !pods) {
    var follow = el('button', 'chip follow', Topics.has(raw) ? 'Unfollow' : '+ Follow \u201C' + raw + '\u201D');
    follow.onclick = function () { Topics.toggle(raw); renderTopics(); };
    box.appendChild(follow);
  }
  if (raw && !blind && !pods) {   // mute anything you can search: an outlet or a word
    var mute = el('button', 'chip', Muted.has(raw) ? 'Unmute' : 'Mute');
    mute.onclick = function () { Muted.toggle(raw); if (Muted.has(raw)) input.value = ''; renderMuted(); restory(); };
    box.appendChild(mute);
  }
  Topics.list().forEach(function (t) {
    var on = t.toLowerCase() === q, chip = el('button', 'chip', t);
    chip.setAttribute('aria-pressed', String(on));
    chip.onclick = function () { input.value = on ? '' : t; renderEntries(); };
    box.appendChild(chip);
  });
  box.hidden = !box.children.length;
  box.scrollLeft = at;
  if (held) Array.prototype.forEach.call(box.children, function (c) { if (c.textContent === held) c.focus({ preventScroll: true }); });
}
