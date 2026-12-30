// Two browsers on one account, running the real web/account.js, library.js and sync.js against the real API code
// (../jaybulb-api, in memory). Run: node test-sync.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";
const API = new URL("../jaybulb-api/", import.meta.url);
const { default: worker } = await import(new URL("src/index.js", API)), { default: schema } = await import(new URL("test/schema.mjs", API));
const db = new DatabaseSync(":memory:"); db.exec("PRAGMA foreign_keys=ON"); db.exec(schema);
const prepare = (sql, args = []) => ({ bind: (...a) => prepare(sql, a), first: async () => db.prepare(sql).get(...args) ?? null, all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }) });
const env = { DB: { prepare, batch: async (l) => { const o = []; for (const s of l) o.push(await s.all()); return o; } }, AUTHMAIL: { fetch: async () => new Response("{}") }, JWT_SECRET: "t", ALLOWED_ORIGIN_SUFFIX: ".jaybulb.com" };
const api = (url, o = {}) => worker.fetch(new Request(url, { ...o, headers: { Origin: "https://bugle.jaybulb.com", ...o.headers } }), env, { waitUntil() {} });
const post = async (p, b, h) => (await api("https://api.jaybulb.com" + p, { method: "POST", headers: { "Content-Type": "application/json", ...h }, body: JSON.stringify(b) })).json();
const c = { email: "b@x.ca", password: "correct horse battery" }; await post("/auth/signup", c); db.exec("UPDATE auth_users SET email_confirmed=1");
const src = (f) => fs.readFileSync(new URL("web/" + f, import.meta.url), "utf8");
const wait = () => new Promise((r) => setTimeout(r, 60));
async function browser(feeds) {
  const store = {}, els = {}, el = () => ({ style: {}, dataset: {}, setAttribute() {}, appendChild() {}, querySelectorAll: () => [], value: "", classList: { add() {}, remove() {}, toggle() {} } });
  const ctx = { console, fetch: api, setTimeout, JSON, Object, Date, Promise, Error, String, Math, navigator: {}, confirm: () => true,
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { getElementById: (id) => (els[id] ??= el()), querySelectorAll: () => [], createElement: el, addEventListener() {} },
    feeds, renderFeeds() {}, refresh() {}, restory() {}, renderStories() {}, imageSrcs: () => [], swipeRemove() {}, renderEntries() {}, open() {}, current: null, el, Coverage: { bar: () => ({}), readingLean: () => 0 } };
  ctx.window = ctx; vm.createContext(ctx);
  ctx.save = () => ctx.BugleAccount.push();
  for (const f of ["library.js", "sync.js", "account.js"]) vm.runInContext(src(f), ctx, { filename: f });
  ctx.document.getElementById("acct-mail").value = c.email; ctx.document.getElementById("acct-pass").value = c.password;
  return { ctx, els, signIn: async () => { els["acct-signin"].onclick(); await wait(); }, sync: async () => { ctx.BugleAccount.push(); await wait(); },
    urls: () => ctx.feeds.map((f) => f.url).sort().join(" "), saved: () => ctx.Library.saved().map((e) => e.url).sort().join(" "), drop: (u) => { ctx.feeds = ctx.feeds.filter((f) => f.url !== u); } };
}
const F = (u) => ({ title: u, url: u }), S = (u) => ({ title: u, url: u, date: new Date(), source: "s" });
const ok = (n) => console.log("ok  ", n);
const a = await browser([F("one"), F("two")]), b = await browser([F("two"), F("three")]);
await a.signIn(); await b.signIn(); await a.sync();
assert.equal(a.urls(), "one three two"); assert.equal(b.urls(), "one three two"); ok("a first sync joins both lists");
a.drop("two"); a.ctx.Library.toggle(S("story")); a.ctx.Topics.toggle("AI"); await a.sync(); await b.sync();
assert.equal(b.urls(), "one three"); assert.equal(b.saved(), "story"); assert.ok(b.ctx.Topics.has("ai")); ok("a removed feed, a saved story and a topic reach the other browser");
await a.sync(); assert.equal(a.urls(), "one three"); ok("the removed feed does not come back");
b.ctx.Library.toggle(b.ctx.Library.saved()[0]); b.ctx.Topics.toggle("AI"); await b.sync(); await a.sync();
assert.equal(a.saved(), ""); assert.ok(!a.ctx.Topics.has("AI")); ok("unsaving and unfollowing reach the other browser");
a.drop("one"); b.ctx.feeds.push(F("four")); await Promise.all([a.sync(), b.sync()]); await a.sync(); await b.sync();
assert.equal(a.urls(), "four three"); assert.equal(b.urls(), "four three"); ok("changes on both at once both land");
a.ctx.feeds.push(F("two")); await a.sync(); await b.sync(); assert.equal(b.urls(), "four three two"); ok("adding a removed feed again works");
// an iPhone app from before items: writes its whole list to the old row
const t = (await post("/auth/token?grant_type=password", c)); const auth = { Authorization: `Bearer ${t.access_token}`, Prefer: "resolution=merge-duplicates" };
await post("/rest/coranto_sync?on_conflict=id", { id: t.user.id, feeds: [F("one"), F("phone")], saved: [], topics: [], muted: [] }, auth); await a.sync();
assert.equal(a.urls(), "four phone three two"); ok("an old iPhone app's new feed comes in, and what you removed stays removed");
assert.equal(JSON.parse(db.prepare("SELECT feeds FROM coranto_sync").get().feeds).length, 4); ok("the old list is kept right for that app");
const fresh = await browser([F("one"), F("two")]); await fresh.signIn(); assert.equal(fresh.urls(), "four phone three two"); ok("a new browser's starter list does not bring back a removed feed");
a.els["acct-signout"].onclick(); await wait(); a.drop("four"); await a.sync(); await b.sync(); assert.ok(b.urls().includes("four")); ok("signed out, nothing syncs");
