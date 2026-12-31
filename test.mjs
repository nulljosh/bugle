// The proxy used to return any https URL with `access-control-allow-origin: *`, which
// made it usable as an anonymizing proxy by any site. These pin the guards.
import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "./functions/feed.js";

const call = (url) =>
  onRequestGet({ request: new Request(`https://bugle.jaybulb.com/feed?url=${encodeURIComponent(url)}`) });

test("rejects non-https", async () => {
  assert.equal((await call("http://example.com/rss")).status, 400);
});

test("rejects loopback and private hosts", async () => {
  for (const h of ["http://localhost/x", "https://127.0.0.1/x", "https://169.254.169.254/x", "https://10.1.2.3/x"]) {
    assert.equal((await call(h)).status, 400, h);
  }
});

test("rejects a malformed url", async () => {
  assert.equal((await call("not a url")).status, 400);
});

test("never returns a wildcard CORS origin", async () => {
  const bad = await call("http://example.com/rss");
  assert.equal(bad.headers.get("access-control-allow-origin"), "https://bugle.jaybulb.com");

  globalThis.fetch = async () => new Response("<rss/>", { headers: { "content-type": "application/xml" } });
  const ok = await call("https://example.com/rss");
  assert.equal(ok.headers.get("access-control-allow-origin"), "https://bugle.jaybulb.com");
});

test("refuses a feed larger than the cap", async () => {
  globalThis.fetch = async () =>
    new Response("x", { headers: { "content-length": String(500 * 1024 * 1024) } });
  assert.equal((await call("https://example.com/big")).status, 413);
  globalThis.fetch = async () => new Response("x".repeat(6 * 1024 * 1024));   // too big and no item to cut at
  assert.equal((await call("https://example.com/big")).status, 413);
});

test("a podcast feed past the cap keeps its newest whole items and still parses", async () => {
  const item = "<item><title>t</title><enclosure url='https://c.com/a.mp3' type='audio/mpeg'/>" + "n".repeat(100000) + "</item>";
  globalThis.fetch = async () => new Response("<rss><channel>" + item.repeat(80) + "</channel></rss>");
  const text = await (await call("https://example.com/pod")).text();
  assert.ok(text.endsWith("</item>\n</channel></rss>\n"));
  assert.ok((text.match(/<item>/g) || []).length < 80 && text.length <= 5 * 1024 * 1024 + 20);
  const { trim } = await import("./functions/feed.js");
  const many = new TextEncoder().encode("<rss><channel>" + "<item>x</item>".repeat(150) + "</channel></rss>");
  assert.equal((new TextDecoder().decode(trim(many, false)).match(/<item>/g) || []).length, 100);
});

// Headline cleaning, shared rules with the Swift app (web/headline.js sets globalThis.Headline).
await import("./web/headline.js");
const { clean, variants } = globalThis.Headline;

test("headline drops section tags, outlet names and asides", () => {
  assert.equal(clean("Opinion | Congress’s Russia Problems"), "Congress’s Russia Problems");
  assert.equal(clean("Storm hits coast - BBC News", "BBC"), "Storm hits coast");
  assert.equal(clean("Rates fall (again) [Video]"), "Rates fall");
});

test("headline variants cut at a clause first, never on a filler word", () => {
  const v = variants("Jaylen Brown ratchets up Jayson Tatum drama: ‘He should stay ready at all times’");
  assert.equal(v[1], "Jaylen Brown ratchets up Jayson Tatum drama");
  assert.ok(variants("Show HN: I put employees inside S&P 500 bubbles").some((x) => x.startsWith("Show HN:")));
  for (const x of v) assert.ok(!["to", "the", "of", "at"].includes(x.split(" ").pop()), x);
  assert.ok(variants("Elon Musk says SpaceX closed Ukraine Starlink ‘loophole,’ which helped Russia target cities").every((v) => !/,’$/.test(v)));
});

// /og: the article preview image, the last thumbnail catch.
const { ogImage, onRequestGet: og } = await import("./functions/og.js");

test("og image reads either attribute order and resolves relative URLs", () => {
  assert.equal(ogImage('<meta property="og:image" content="https://x.com/i.jpg?a=1&amp;b=2">', "https://e.com/s"), "https://x.com/i.jpg?a=1&b=2");
  assert.equal(ogImage('<meta content="/p.png" name="twitter:image">', "https://e.com/a/s"), "https://e.com/p.png");
  assert.equal(ogImage("<title>none</title>", "https://e.com/"), null);
});

test("og refuses private hosts like the feed proxy", async () => {
  const r = await og({ request: new Request("https://bugle.jaybulb.com/og?url=" + encodeURIComponent("https://127.0.0.1/x")) });
  assert.equal(r.status, 400);
});

// Coverage grouping, shared rules with Coverage.swift (web/coverage.js is a classic script).
const { readFileSync } = await import("node:fs");
(await import("node:vm")).runInThisContext(readFileSync(new URL("./web/coverage.js", import.meta.url), "utf8"));

test("coverage groups one story across outlets, counts newsrooms once, flags blindspots", () => {
  const e = (title, source, t) => ({ title, source, url: source + t, date: new Date(t) });
  const stories = Coverage.cluster([
    e("Senate passes border funding bill after long debate", "Fox News", 3),
    e("Border funding bill passes Senate", "NY Post", 2),
    e("Senate approves border funding package", "NY Post Opinion", 1),
    e("Apple ships new MacBook", "Daring Fireball", 0),
  ]);
  assert.equal(stories.length, 2);
  const border = stories.find((s) => s.entries.length === 3);
  assert.equal(border.publishers, 2);
  assert.equal(border.blindspot, "right");
  assert.deepEqual(stories.find((s) => s.entries.length === 1).counts, { left: 0, center: 0, right: 0 });
  const newest = [{ publishers: 1, lead: { date: new Date(9) } }, border];
  assert.equal(Coverage.today(newest, 10)[0], border);           // two newsrooms outrank a newer single-source story
  assert.equal(Coverage.today(newest, 864e5 + 10)[0], newest[0]); // a day later it is no longer Today
  const post = Coverage.search("ny post", stories);                // an outlet's search leads with its own copy
  assert.equal(post.length, 1);
  assert.equal(post[0].lead.source, "NY Post");
  assert.equal(post[0].entries.length, 3);
  assert.equal(border.lead.source, "Fox News");                    // the grouped story itself is untouched
  const papers = Coverage.cluster([e("Markets rally", "Wall Street Journal", 2), e("My week", "Journal", 1)]);
  assert.deepEqual(Coverage.search("Journal", papers).map((s) => s.lead.source), ["Journal"]);
});

test("outlet colors are readable in light and dark, and name real outlets", () => {
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [i, [light, dark]] of Coverage.PALETTE.entries()) {
    assert.ok(ratio(light, "#ffffff") >= 4.5 && ratio(dark, "#000000") >= 4.5, "palette " + i);
  }
  assert.equal(Coverage.colors("The Verge"), Coverage.PALETTE[4]);   // pins the hash; Swift checks the same index
  for (const [name, [light, dark]] of Object.entries(Coverage.BRAND)) {
    assert.ok(name in Coverage.OUTLETS, name + " is not an outlet");
    assert.ok(ratio(light, "#ffffff") >= 4.5, name + " light " + light);
    assert.ok(ratio(dark, "#000000") >= 4.5, name + " dark " + dark);
  }
});

// Image sharpening, shared with FeedParser.sharpen (web/parse.js is a classic script).
(await import("node:vm")).runInThisContext(readFileSync(new URL("./web/parse.js", import.meta.url), "utf8"));

test("local desks take their newsroom's color", () => {
  assert.deepEqual(Coverage.colors("CBC Toronto"), Coverage.colors("CBC"));
  assert.deepEqual(Coverage.colors("Global BC"), Coverage.colors("Global News"));
  assert.deepEqual(Coverage.colors("NY Post Opinion"), Coverage.BRAND["NY Post Opinion"]);
});

test("one shared word does not make one story", () => {
  const e = (title, source, t) => ({ title, source, url: source + t, date: new Date(t) });
  assert.equal(Coverage.cluster([e("Mayor of Kingstown Season 5 release date on Netflix", "NY Post", 2), e("Netflix and panic?", "Daily Wire", 1)]).length, 2);
});

test("mute hides an outlet by name or a word in the headline", () => {
  const e = { title: "Canucks lose again", source: "The Province" };
  assert.ok(Coverage.muted(e, ["the province"]));
  assert.ok(Coverage.muted(e, ["CANUCKS"]));
  assert.ok(!Coverage.muted(e, ["BBC", "Raptors"]));
});

test("BBC thumbnails ask for the 976 px copy, other hosts untouched", () => {
  assert.equal(sharpen("https://ichef.bbci.co.uk/ace/standard/240/cpsprodpb/a.jpg"), "https://ichef.bbci.co.uk/ace/standard/976/cpsprodpb/a.jpg");
  assert.equal(sharpen("https://ichef.bbci.co.uk/news/240/cpsprodpb/a.jpg"), "https://ichef.bbci.co.uk/news/976/cpsprodpb/a.jpg");
  assert.equal(sharpen("https://i.guim.co.uk/img/x.jpg?width=700"), "https://i.guim.co.uk/img/x.jpg?width=700");
  assert.equal(sharpen("https://nypost.com/wp-content%2Fuploads%2Fa.jpg?w%3D1024"), "https://nypost.com/wp-content/uploads/a.jpg?w=1024");
});

test("reading time: 230 words a minute, short summaries untimed", () => {
  const words = (n) => Array(n).fill("word").join(" ");
  assert.equal(readingTime(words(149)), "");
  assert.equal(readingTime(words(150)), "1 min read");
  assert.equal(readingTime(words(231)), "2 min read");
});

// Story timeline, shared rule with Archive.earlier (web/timeline.js is a classic script).
(await import("node:vm")).runInThisContext(readFileSync(new URL("./web/timeline.js", import.meta.url), "utf8"));

test("timeline finds the earlier coverage only", () => {
  const e = (title, hoursAgo) => ({ title, url: title, date: new Date(Date.now() - hoursAgo * 3600000), source: "BBC" });
  const lead = e("Hurricane Maria makes landfall in Florida", 1);
  const story = { lead, entries: [lead, e("Hurricane Maria nears Florida", 20)] };
  const found = Timeline.earlier(story, [e("Hurricane Maria strengthens off Florida coast", 30), e("Florida votes on budget", 40),
    e("Hurricane Maria landfall Florida live", 0.5)]);
  assert.deepEqual(found.map((x) => x.title), ["Hurricane Maria nears Florida", "Hurricane Maria strengthens off Florida coast"]);
});

test("a busy topic does not swallow its neighbours", () => {
  const e = (title, source, h) => ({ title, source, url: title, date: new Date(Date.now() - h * 3600000) });
  const day = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => e("Apple iPhone Duo review roundup part " + n, "Macworld", 10 + n));
  const duo = Coverage.cluster(day.concat([e("Apple wants to fix Safari's cramped layout on iPhone Duo", "MacRumors", 5),
    e("Apple exploring fix for Safari's cramped layout on the iPhone Duo's outer display", "9to5Mac", 4),
    e("Using an Apple Pencil with the iPhone Duo: what to know", "MacRumors", 3),
    e("New Apple TV 4K adds Siri AI support", "Six Colors", 2)]));
  const size = (word) => duo.find((s) => s.entries.some((x) => x.title.includes(word))).entries.length;
  assert.deepEqual([size("Safari"), size("Pencil"), size("Siri")], [2, 1, 1]);
});

// Podcasts: which enclosure is an episode, and how long it runs. Same rules as FeedParser.isAudio and seconds.
(await import("node:vm")).runInThisContext(readFileSync(new URL("./web/parse.js", import.meta.url), "utf8"));
test("an audio enclosure is an episode; an image is not", () => {
  assert.ok(isAudio("audio/mpeg", "https://x.com/a"));
  assert.ok(isAudio("", "https://x.com/a.m4a?x=1"));
  assert.ok(!isAudio("image/jpeg", "https://x.com/a.mp3"));
  assert.ok(!isAudio("", "https://x.com/a.jpg"));
});
test("BBC episode audio is played over https", () => {
  assert.equal(httpsBbc("http://open.live.bbc.co.uk/mediaselector/6/redir/proto/http/vpid/p1.mp3"), "https://open.live.bbc.co.uk/mediaselector/6/redir/proto/https/vpid/p1.mp3");
  assert.equal(httpsBbc("http://other.com/a.mp3"), "http://other.com/a.mp3");
});
test("itunes:duration reads clock or seconds", () => {
  assert.equal(seconds("1:02:03"), 3723);
  assert.equal(seconds("16:40"), 1000);
  assert.equal(seconds("600"), 600);
  assert.equal(seconds(""), 0);
  assert.equal(seconds("abc"), 0);
  assert.equal(listenTime({ seconds: 1000 }), "17 min");
  assert.equal(listenTime({ seconds: 0 }), "");
});
test("pictures load over https; BBC podcast art asks for 480 px", () => {
  assert.equal(sharpen("http://ichef.bbci.co.uk/images/ic/3000x3000/p0.jpg"), "https://ichef.bbci.co.uk/images/ic/480x480/p0.jpg");
  assert.equal(sharpen("https://x.com/a.jpg"), "https://x.com/a.jpg");
});
// The Briefing's first line: abbreviations do not end a sentence. Same rule as BriefingView.firstLine.
(await import("node:vm")).runInThisContext(readFileSync(new URL("./web/briefing.js", import.meta.url), "utf8"));
test("briefing first line skips abbreviations", () => {
  assert.equal(firstLine("The vote passed late on Sunday. Both sides claimed a win."), "The vote passed late on Sunday.");
  assert.equal(firstLine("New report sheds light New report sheds light More than seven years on. Next.", "New report sheds light"), "More than seven years on.", "a repeated headline is not the first line");
  assert.equal(firstLine("The U.S. and B.C. agreed on Saturday. More soon."), "The U.S. and B.C. agreed on Saturday.");
});
test("the podcast digest takes one episode a show, five at most", () => {
  const list = ["A", "A", "B", "C", "D", "E", "F"].map((source, n) => ({ source, n }));
  assert.deepEqual(Digest.picks(list).map((e) => e.n), [0, 2, 3, 4, 5]);
});
test("the podcast digest opens by itself once a day, only when asked to", () => {
  const kept = new Map(), before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); } } });
  try {
    assert.equal(Digest.due(), false);   // off until asked for
    kept.set("bugle.digestDaily", "1");
    kept.set("bugle.digestDay", "Mon Jan 01 2024");
    assert.equal(Digest.due(), true);
    Digest.opened();
    assert.equal(Digest.due(), false);
  } finally {
    if (before) Object.defineProperty(globalThis, "localStorage", before); else delete globalThis.localStorage;
  }
});
test("an episode's transcript: captions before a web page, words only", () => {
  const node = (...els) => ({ getElementsByTagName: () => els.map((a) => ({ getAttribute: (k) => a[k] ?? null })) });
  const page = { url: "https://x.com/t.html", type: "text/html" }, vtt = { url: "http://x.com/t.vtt", type: "text/vtt" };
  assert.equal(transcriptFor(node(page, vtt), "https://x.com/"), "https://x.com/t.vtt");
  assert.equal(transcriptFor(node(page), "https://x.com/"), "https://x.com/t.html");
  assert.equal(transcriptFor(node({ url: "https://x.com/t.pdf", type: "application/pdf" }), "https://x.com/"), "");
  assert.equal(transcriptFor(node(), "https://x.com/"), "");
  assert.equal(transcriptText("WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\n<v Ann>Hello &amp; welcome\n\n00:03.000 --> 00:05.000\nto the show."), "Hello & welcome to the show.");
  assert.equal(transcriptText("1\r\n00:00:01,000 --> 00:00:03,000\r\nIn 2026\r\n\r\n2\r\n00:00:03,000 --> 00:00:05,000\r\nit rained."), "In 2026 it rained.");
  assert.equal(transcriptText('{"segments":[{"body":"One"},{"body":"two."}]}'), "One two.");
  assert.equal(transcriptText("<html><head><title>x</title></head><body><p>Hi</p><p>there.</p></body></html>"), "Hi there.");
});
test("a long transcript is summarized in parts, then as a whole", async () => {
  const asked = [], e = { title: "Bridges", source: "Show", transcript: "https://x.com/t.txt" };
  globalThis.askAI = async (body) => { asked.push(body); return { points: ["Point one.", "Point two."] }; };
  globalThis.fetch = async () => new Response("They talked about the old bridge. ".repeat(800));   // about 27,000 characters
  assert.deepEqual(await episodeSummary(e, () => true), ["Point one.", "Point two."]);
  assert.equal(asked.length, 4);
  assert.ok(asked.every((a) => a.episode && a.text.length <= 12000));
  assert.equal(await episodeSummary(e, () => false), null);   // the sheet was closed
  assert.equal(asked.length, 4);
  assert.equal(await episodeSummary({ title: "No transcript" }, () => true), null);
  globalThis.fetch = async () => new Response("gone", { status: 404 });
  assert.equal(await episodeSummary(e, () => true), null);
});
// A Hacker News thread keeps HN's own tags and nothing else. Same rule as HNComments.clean.
(await import("node:vm")).runInThisContext(readFileSync(new URL("./web/hn.js", import.meta.url), "utf8"));
test("hn comments keep only HN's tags", () => {
  const ok = '<p>hi <i>x</i> <a href="https://a.b/c" rel="nofollow">l</a></p>';
  assert.equal(HN.clean(ok), ok);
  const gh = '<a href="https:&#x2F;&#x2F;github.com&#x2F;a" rel="nofollow">github.com&#x2F;a</a>';   // HN escapes the slashes
  assert.equal(HN.clean(gh), gh);
  assert.equal(HN.clean('<script>alert(1)</script><p onclick="x">a</p><img src=x onerror=y><a href="javascript:x">b</a>'), "alert(1)a</p>b</a>");
  assert.equal(HN.id({ html: '<a href="https://news.ycombinator.com/item?id=42">c</a>', url: "" }), "42");
});
// Ground News's collections, same rules as Coverage.collections.
test("collections pick by side, biggest first", () => {
  const s = (left, right, pubs) => ({ counts: { left, center: 0, right }, publishers: pubs, lead: { date: 0 }, blindspot: null });
  const a = s(2, 0, 2), b = s(1, 1, 2), c = s(3, 1, 4);
  assert.deepEqual(Coverage.pick("popular left", [a, b, c]), [c, a]);
  assert.deepEqual(Coverage.pick("Both Sides", [a, b, c]), [c, b]);
  assert.equal(Coverage.pick("BBC", [a]), undefined);
});
// The hero's full-size picture, same rules as HiRes.swift.
(await import("node:vm")).runInThisContext(readFileSync(new URL("./web/hires.js", import.meta.url), "utf8"));
test("hero pictures ask for the big copy", () => {
  assert.equal(HiRes.upsize("https://ichef.bbci.co.uk/ace/standard/976/cps/a.jpg"), "https://ichef.bbci.co.uk/ace/standard/1536/cps/a.jpg");
  assert.match(HiRes.upsize("https://nypost.com/a.jpg?quality=75&strip=all&w=1024"), /w=1600$/);
  assert.equal(HiRes.upsize("https://example.com/a.jpg"), "https://example.com/a.jpg");
  assert.equal(HiRes.widest(["x?width=700&fit=max", "x?width=1065&fit=max", "x?width=140"]), "x?width=1065&fit=max");
});
// Photos inside a full-text story, same rules as FullText.swift.
(await import("node:vm")).runInThisContext(readFileSync(new URL("./web/fulltext.js", import.meta.url), "utf8"));
test("full text takes a figure's real picture and knows the lead at any size", () => {
  assert.equal(figurePicture(["data:image/gif;base64,R0", "/placeholder.png", "/a.jpg?w=1"], "https://x.com/news/s"), "https://x.com/a.jpg?w=1");
  assert.equal(figurePicture(["http://x.com/a.jpg"], "https://x.com/s"), "https://x.com/a.jpg");
  assert.equal(figurePicture(["javascript:alert(1)"], "https://x.com/s"), "");
  assert.equal(pictureKey("https://ichef.bbci.co.uk/ace/standard/976/cps/a.jpg"), pictureKey("https://ichef.bbci.co.uk/news/480/cps/a.jpg.webp"));
  assert.equal(pictureKey("https://x.com/up/a-300x200.jpg"), pictureKey("https://x.com/up/a.jpg?w=1024"));
  assert.notEqual(pictureKey("https://x.com/image?url=a.jpg"), pictureKey("https://x.com/image?url=b.jpg"));
});
// Titles a feed escaped twice decode, same as String.decodingEntities.
test("twice-escaped titles decode", () => {
  assert.equal(decodeEntities("iFixit&#8217;s look &amp; feel &#x2014; &#9999999;"), "iFixit’s look & feel — &#9999999;");
});

// AI helpers (functions/ai.js): only the reader's own page may ask, and whatever the model says is checked before use.
import { onRequestPost, points, picks } from "./functions/ai.js";

const said = (text) => ({ output: [{ type: "message", content: [{ text }] }] });
function ask(body, text = "", origin = "https://bugle.jaybulb.com") {
  const kept = new Map();
  globalThis.caches = { default: { match: async (r) => kept.get(r.url)?.clone(), put: async (r, v) => { kept.set(r.url, v); } } };
  const env = { AI: { calls: 0, async run() { this.calls++; return said(text); } } };
  const send = () => onRequestPost({ request: new Request("https://bugle.jaybulb.com/ai", { method: "POST", headers: { origin }, body: JSON.stringify(body) }), env, waitUntil: () => {} });
  return { env, send };
}
const story = "The council voted on Monday to keep the old bridge open. ".repeat(12);

test("the AI helper answers only this site, and only real questions", async () => {
  assert.equal((await ask({ job: "summary", text: story }, "", "https://evil.example").send()).status, 403);
  assert.equal((await ask({ job: "summary", text: "Too short." }).send()).status, 400);
  assert.equal((await ask({ job: "sift", rule: "", titles: ["a"] }).send()).status, 400);
  assert.equal((await ask({ job: "write me a poem" }).send()).status, 400);
  assert.equal((await ask({ job: "sift", rule: "x", titles: Array(41).fill("a") }).send()).status, 400);
});

test("a summary comes back as clean lines, once paid for", async () => {
  const a = ask({ job: "summary", title: "Bridge", text: story }, "- The council voted.\n2. The bridge stays open.\nIt was Monday.");
  assert.deepEqual((await (await a.send()).json()).points, ["The council voted.", "The bridge stays open.", "It was Monday."]);
  await a.send();
  assert.equal(a.env.AI.calls, 1);
  assert.equal((await ask({ job: "summary", text: story }, "NONE").send()).status, 502);
  assert.equal(points("One line only."), null);
  assert.equal(points("The council voted. The bridge stays. It was Monday.").length, 3);
});

test("only plain headline numbers hide anything", async () => {
  assert.deepEqual(picks("1, 3, 3, 9", 4), [0, 2]);
  assert.deepEqual(picks("NONE", 4), []);
  assert.deepEqual(picks("Headlines 1 and 2 are gossip", 4), []);
  assert.deepEqual((await (await ask({ job: "sift", rule: "gossip", titles: ["a", "b"] }, "2").send()).json()).hide, [1]);
});

test("one address cannot ask all day", async () => {
  const a = ask({ job: "sift", rule: "gossip", titles: ["a"] }, "NONE");
  let last;
  for (let i = 0; i < 152; i++) { const body = JSON.stringify({ job: "sift", rule: "gossip " + i, titles: ["a"] }); last = await onRequestPost({ request: new Request("https://bugle.jaybulb.com/ai", { method: "POST", headers: { origin: "https://bugle.jaybulb.com" }, body }), env: a.env, waitUntil: () => {} }); }
  assert.equal(last.status, 429);
});

test("numbers and times are translated, whatever else the catalog holds", async () => {
  const { readFileSync } = await import("node:fs"), vm = await import("node:vm");
  const src = readFileSync(new URL("./web/i18n.js", import.meta.url), "utf8");
  const say = (lang, text) => {
    const node = { nodeValue: text }, left = [node];
    vm.runInNewContext(src, {
      navigator: { languages: [lang] }, NodeFilter: { SHOW_TEXT: 4 }, MutationObserver: class { observe() {} },
      document: { documentElement: {}, body: {}, createTreeWalker: () => ({ nextNode: () => left.pop() }) },
    });
    return node.nodeValue;
  };
  assert.equal(say("fr", "5 stories · 4 min"), "5 articles · 4 min");
  assert.equal(say("ar", "5 stories · 4 min"), "5 قصص · 4 د");
  for (const lang of ["ar", "de", "fr", "ja"]) assert.notEqual(say(lang, "7h ago"), "7h ago", lang);
  assert.equal(say("fr", "Two words"), "Two words");
  for (const text of ["Two words", "7h ago", "5 stories · 4 min", "Trump signs legislation to ban Chinese cars from US market"]) assert.equal(say("en", text), text);
});
