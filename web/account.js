// Optional Bugle account on jaybulb-api, the fleet's shared auth. One job: your followed feeds follow you to every
// device and the app. Mirrors ios/Sources/Shared/Services/Account.swift. The session (refresh token) is kept in
// localStorage on this browser only. Needs reader.js loaded first (feeds, save, renderFeeds, refresh).
(function () {
  var API = 'https://api.jaybulb.com', BACK = 'https://bugle.jaybulb.com/', KEY = 'coranto.session';
  var session = null, access = null;
  try { session = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  var $ = function (id) { return document.getElementById(id); };

  var PLAIN = { 'Invalid login credentials': "That email and password don't match.",
    'Email not confirmed': 'Confirm your email first: the link is in your inbox.', 'slow down': 'Too many tries. Wait a minute and try again.' };
  async function call(method, path, body, token, headers) {
    var h = Object.assign({ 'Content-Type': 'application/json' }, headers || {});
    if (token) h.Authorization = 'Bearer ' + token;
    var r = await fetch(API + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined });
    var json = await r.json().catch(function () { return {}; });
    if (!r.ok) { var err = new Error(PLAIN[json.error] || json.error || 'Something went wrong (' + r.status + ').'); err.status = r.status; throw err; }
    return json;
  }
  function keep(s) {
    access = s.access_token;
    session = { id: s.user.id, email: s.user.email, refresh: s.refresh_token };
    try { localStorage.setItem(KEY, JSON.stringify(session)); } catch (e) {}
  }
  function forget() { session = null; access = null; try { localStorage.removeItem(KEY); localStorage.removeItem('bugle.sync'); } catch (e) {} }
  async function authed(method, path, body, headers) {
    if (!access) await renew();
    try { return await call(method, path, body, access, headers); }
    catch (e) { if (e.status !== 401) throw e; await renew(); return call(method, path, body, access, headers); }
  }
  async function renew() {
    if (!session) throw new Error('Please sign in again.');
    try { keep(await call('POST', '/auth/token?grant_type=refresh_token', { refresh_token: session.refresh })); }
    catch (e) { forget(); render(); throw new Error('Please sign in again.'); }
  }

  // Your feeds, saved stories, topics and mutes as items (sync.js), so adding and removing both reach every device.
  // Reading history stays one joined list: it only grows. Mirrors Account.sync in the app.
  var light = function (e) { return { title: e.title, url: e.url, date: e.date, source: e.source, image: e.image || '', audio: e.audio || '' }; };   // the body stays in the browser it was read in
  var entry = function (d) { return { title: d.title, url: d.url, date: new Date(d.date || 0), source: d.source || '', image: d.image || '', audio: d.audio || '', html: '' }; };
  var item = function (kind, id, data) { return { kind: kind, id: id, data: data }; };
  var asItems = function (feeds, saved, topics, muted) {
    return feeds.map(function (f) { return item('feed', f.url, { title: f.title, url: f.url }); })
      .concat(saved.map(function (e) { return item('saved', e.url, light(e)); }))
      .concat(topics.map(function (w) { return item('topic', w.toLowerCase(), { word: w }); }))
      .concat(muted.map(function (w) { return item('mute', w.toLowerCase(), { word: w }); }))
      .filter(function (it) { return it.id && it.id.length <= 2000 && JSON.stringify(it.data).length <= 8000; });
  };
  function here() { var o = {}; asItems(feeds, Library.saved(), Topics.list(), Muted.list()).forEach(function (it) { o[Sync.key(it)] = it; }); return o; }
  function apply(add, remove) {
    add.forEach(function (it) {
      if (it.kind === 'feed') { if (!feeds.some(function (f) { return f.url === it.id; })) feeds.push({ title: it.data.title, url: it.data.url }); }
      else if (it.kind === 'saved') Library.merge([entry(it.data)], []);
      else if (it.kind === 'topic') { if (!Topics.has(it.data.word)) Topics.toggle(it.data.word); }
      else if (it.kind === 'mute') { if (!Muted.has(it.data.word)) Muted.toggle(it.data.word); }
    });
    remove.forEach(function (k) {
      var kind = k.slice(0, k.indexOf('/')), id = k.slice(k.indexOf('/') + 1);
      if (kind === 'feed') { for (var i = feeds.length; i--;) if (feeds[i].url === id) feeds.splice(i, 1); }
      else if (kind === 'saved') Library.saved().filter(function (e) { return e.url === id; }).forEach(Library.toggle);
      else if (kind === 'topic') { if (Topics.has(id)) Topics.toggle(id); }
      else if (kind === 'mute') { if (Muted.has(id)) Muted.toggle(id); }
    });
    return add.length + remove.length;
  }
  var STATE = 'bugle.sync', quiet = false, running = null, again = false;
  function loadState() { try { var s = JSON.parse(localStorage.getItem(STATE)); if (s && s.user === session.id) return s; } catch (e) {} return Object.assign(Sync.fresh(), { user: session.id, first: true }); }
  var rpc = function (name, body) { return authed('POST', '/rpc/' + name, Object.assign({ app: 'bugle' }, body)); };

  async function syncOnce() {
    var state = loadState(), changed = 0, me = session.id;
    var put = function (r) { quiet = true; try { changed += apply(r.add, r.remove); if (changed) save(); } finally { quiet = false; } };   // our own changes don't start another sync
    var stay = function () { if (!session || session.id !== me) throw new Error('Signed out.'); };
    for (var more = true; more;) {
      var got = await rpc('items_pull', { since: state.mark }); stay();
      put(Sync.take(state, here(), got.items, state.first)); state.mark = got.seq; more = got.more;
    }
    // apps from before items still write the old row: take what is new in it
    var row = (await authed('GET', '/rest/coranto_sync'))[0] || {}; stay();
    put({ add: Sync.old(state, here(), asItems((row.feeds || []).filter(function (f) { return f && f.url; }), (row.saved || []).filter(function (e) { return e && e.url; }), row.topics || [], row.muted || [])), remove: [] });
    var before = Library.history().length;
    Library.merge([], (row.history || []).map(entry)); changed += Library.history().length - before;
    for (var tries = 0; tries < 3; tries++) {
      var out = Sync.send(state, here()), clash = false;
      for (var i = 0; i < out.length; i += 100) {
        var part = out.slice(i, i + 100), r = await rpc('items_push', { items: part }); stay();
        Sync.sent(state, part, r.saved);
        if (r.conflicts.length) { clash = true; put(Sync.take(state, here(), r.conflicts, false)); }
      }
      if (!clash) break;
    }
    state.first = false;
    try { localStorage.setItem(STATE, JSON.stringify(state)); } catch (e) {}
    // and keep that old row right for them
    await authed('POST', '/rest/coranto_sync?on_conflict=id', { id: me, feeds: feeds, saved: Library.saved().slice(0, 200).map(light),
      history: Library.history().slice(0, 100).map(light), topics: Topics.list(), muted: Muted.list() }, { Prefer: 'resolution=merge-duplicates' });
    if (changed) { renderFeeds(); renderLibrary(); renderMuted(); refresh(); }
  }
  // One at a time; a change made while one runs gets its own turn after it.
  function sync() {
    if (running) { again = true; return running; }
    return running = (async function () { try { do { again = false; await syncOnce(); } while (again && session); } finally { running = null; } })();
  }
  window.BugleAccount = { push: function () { if (session && !quiet) sync().catch(function () {}); } };

  function say(text) { $('acct-note').textContent = text || 'Optional. Your feeds, saved stories, topics and mutes follow you to every device and the app. Reading never needs an account.'; }
  function render() {
    $('acct-out').hidden = !!session; $('acct-in').hidden = !session;
    if (session) $('acct-email').textContent = session.email;
  }
  async function act(work) {
    var btns = document.querySelectorAll('#settings .acct button');
    btns.forEach(function (b) { b.disabled = true; });
    try { await work(); } catch (e) { say(e.message || 'Could not reach the server. Try again.'); }
    btns.forEach(function (b) { b.disabled = false; });
    render();
  }
  var creds = function () { return { email: $('acct-mail').value.trim(), password: $('acct-pass').value }; };

  $('acct-signin').onclick = function () { act(async function () { keep(await call('POST', '/auth/token?grant_type=password', creds())); say(); await sync();
    if (!Topics.list().length && window.TopicPicker) TopicPicker.show(); }); };   // a new account: what do you follow?
  $('acct-signup').onclick = function () { act(async function () {
    var c = creds(); if (c.password.length < 8) throw new Error('Use 8 or more characters for the password.');
    await call('POST', '/auth/signup', Object.assign(c, { redirect_to: BACK })); say('Check ' + c.email + ' for a link to confirm your account, then sign in.'); }); };
  $('acct-forgot').onclick = function () { act(async function () {
    await call('POST', '/auth/recover', { email: creds().email, redirect_to: BACK }); say('If ' + creds().email + ' has an account, a reset link is on its way.'); }); };
  $('acct-signout').onclick = function () { act(async function () { await authed('POST', '/auth/logout').catch(function () {}); forget(); say(); }); };
  $('acct-delete').onclick = function () {
    if (!confirm('Delete your Bugle account and the feeds synced to it? Feeds in this browser stay.')) return;
    act(async function () { await authed('DELETE', '/auth/user'); forget(); say('Your account and its synced feeds are deleted.'); });
  };
  say(); render();
  if (session) sync().catch(function () {});
})();
