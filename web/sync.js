// What to send and what to change when an account syncs. Pure, so test.mjs covers it. Mirrors Sync.swift.
// Everything you keep is one item on the server (jaybulb-api items): key "feed/<url>", "saved/<url>", "topic/<word>", "mute/<word>".
// state: { mark, seq: { key: version last seen }, base: { key: 1 } }, base being what this device and the account last agreed on.
// Here but not in base: added here. In base but not here: removed here. A removal is an item too, so it reaches every device.
var Sync = {
  fresh: function () { return { mark: 0, seq: {}, base: {} }; },
  key: function (it) { return it.kind + '/' + it.id; },
  // The server's items: which to add here and which to remove. On a first sync a removal made elsewhere wins over this device's starter list.
  take: function (state, local, items, first) {
    var add = [], remove = [];
    items.forEach(function (it) {
      var k = Sync.key(it), here = k in local, agreed = k in state.base;
      state.seq[k] = it.seq;
      if (it.deleted) { if (here && (agreed || first)) remove.push(k); delete state.base[k]; }
      else if (here) state.base[k] = 1;
      else if (!agreed) { add.push(it); state.base[k] = 1; }   // agreed but not here: removed here, send() says so
    });
    return { add: add, remove: remove };
  },
  // Rows an older app wrote to the old list: only what the account has never seen as an item, or a removal would come back.
  old: function (state, local, items) { return items.filter(function (it) { var k = Sync.key(it); return !(k in local) && !(k in state.seq) && !(k in state.base); }); },
  send: function (state, local) {
    var out = [];
    for (var k in local) if (!(k in state.base)) out.push(Object.assign({ base: state.seq[k] || 0 }, local[k]));
    for (var b in state.base) if (!(b in local)) out.push({ kind: b.slice(0, b.indexOf('/')), id: b.slice(b.indexOf('/') + 1), deleted: true, base: state.seq[b] || 0 });
    return out;
  },
  sent: function (state, sent, saved) {
    var gone = {}; sent.forEach(function (it) { if (it.deleted) gone[Sync.key(it)] = 1; });
    saved.forEach(function (s) { var k = Sync.key(s); state.seq[k] = s.seq; if (gone[k]) delete state.base[k]; else state.base[k] = 1; });
  }
};
if (typeof module !== 'undefined') module.exports = Sync;
