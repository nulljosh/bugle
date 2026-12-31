// Records docs/tour.gif for the README: the real web reader, live feeds, every feature with a few words beside it.
//   PLAYWRIGHT=/path/to/node_modules/playwright/index.js CHROME=/path/to/chrome-headless-shell node scripts/readme-gif.mjs
// Needs ffmpeg. Moving moments are filmed at 12 frames a second and still ones held as one frame, so the file stays small.
import http from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { tmpdir } from 'node:os';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const root = path.resolve(import.meta.dirname, '..'), web = path.join(root, 'web'), dir = mkdtempSync(path.join(tmpdir(), 'bugle-tour-'));
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };
const STAGE = `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; width: 900px; height: 900px; background: linear-gradient(#2FA0FF, #0A45C8); font-family: -apple-system, "SF Pro Display", sans-serif; color: #fff; overflow: hidden; }
  .side { position: absolute; left: 48px; top: 0; bottom: 0; width: 370px; display: flex; flex-direction: column; justify-content: center; }
  .side img { width: 150px; height: 150px; margin: 0 0 24px -8px; } h1 { font-size: 46px; line-height: 50px; letter-spacing: -.03em; margin: 0 0 12px; } p { font-size: 23px; line-height: 31px; margin: 0; }
  iframe { position: absolute; right: 48px; top: 28px; width: 390px; height: 844px; border: 0; border-radius: 40px; background: #fff; box-shadow: 0 24px 64px rgba(2, 26, 77, .45); }
</style><div class="side"><img src="/horn.svg" alt=""><h1 id="h"></h1><p id="p"></p></div><iframe id="f" src="/read.html"></iframe>`;

// A calm front page: the recorder leaves stories about crime, death and gossip out of the feeds it films.
const GRIM = /epstein|\bslur|murder|\bkill|\bdead\b|death|\bdie[sd]?\b|\brape|assault|shoot|crash|abuse|\bsex|accused|avalanche|attack|antisemit|lecturing|suspect|spyware|charge[sd]/i;
const calm = (xml) => xml.replace(/<(item|entry)[\s>][\s\S]*?<\/\1>/g, (it) => GRIM.test((it.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || '') ? '' : it);
const cache = new Map();
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/stage') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(STAGE); }
  if (/^\/(feed|og)$/.test(url.pathname)) {   // the live site's own feed proxy
    try {
      if (!cache.has(req.url)) { const r = await fetch('https://bugle.jaybulb.com' + req.url); cache.set(req.url, [r.status, r.headers.get('content-type') || 'text/plain', url.pathname === '/feed' ? calm(await r.text()) : Buffer.from(await r.arrayBuffer())]); }
      const [status, type, body] = cache.get(req.url); res.writeHead(status, { 'content-type': type }); return res.end(body);
    } catch { res.writeHead(502); return res.end(); }
  }
  const file = path.normalize(path.join(web, url.pathname));
  if (!file.startsWith(web + path.sep) || !existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

const browser = await chromium.launch({ headless: true, args: ['--mute-audio'], ...(process.env.CHROME && { executablePath: process.env.CHROME }) })   // no window, no sound;
const page = await browser.newPage({ viewport: { width: 900, height: 900 }, serviceWorkers: 'block' });
await page.addInitScript(() => { localStorage.setItem('bugle.topicsPicked', '1'); localStorage.setItem('bugle.region', 'Vancouver'); });
await page.goto(`http://127.0.0.1:${server.address().port}/stage`, { waitUntil: 'domcontentloaded' });
const app = page.frame({ url: /read\.html/ }) || await page.waitForEvent('framenavigated').then(() => page.frame({ url: /read\.html/ }));

const frames = [];
const shoot = async (ms) => { const f = path.join(dir, String(frames.length).padStart(4, '0') + '.png'); await page.screenshot({ path: f, timeout: 60000 }); frames.push([f, ms]); };
const say = (h, p) => page.evaluate(([h, p]) => { document.getElementById('h').textContent = h; document.getElementById('p').textContent = p; }, [h, p]);
const settle = (ms) => page.waitForTimeout(ms);
const glide = async (to) => {   // scroll the reader smoothly, frame by frame
  const from = await app.evaluate(() => scrollY);
  for (let i = 1; i <= 8; i++) { const k = i / 8, e = k * k * (3 - 2 * k); await app.evaluate((y) => scrollTo(0, y), from + (to - from) * e); await shoot(80); }
};
const go = async (hash) => { await app.evaluate((h) => { location.hash = h; }, hash); await settle(500); };
const scene = async (h, p, act, hold = 2000) => {
  try { await say(h, p); await act?.(); await settle(700);
    await app.waitForFunction(() => [...document.images].every((i) => i.complete || !i.checkVisibility() || i.getBoundingClientRect().top > innerHeight || i.getBoundingClientRect().bottom < 0), null, { timeout: 8000 }).catch(() => {});   // pictures on screen are in
    await shoot(hold); } catch (e) { console.warn('skipped', h, e.message.split('\n')[0]); }
};

// the splash, stepped by hand so it films at an even speed
await say('Bugle', 'All your news, one timeline.');
await app.waitForSelector('#splash svg');
await app.evaluate(() => { const s = document.getElementById('splash'), copy = s.cloneNode(true); s.replaceWith(copy); });   // the page's own timer removes the first one
await app.waitForSelector('.row.story', { state: 'attached', timeout: 60000 });
await settle(9000);   // every feed and picture in
for (let t = 0; t <= 1740; t += 83) {
  await app.evaluate((t) => document.getElementById('splash').getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = t; }), t);
  await shoot(83);
}
await app.evaluate(() => document.getElementById('splash').remove());
await scene('One timeline', 'Newspapers, blogs, Hacker News and podcasts. Any RSS feed or site.');
await scene('One row a story', 'One headline, however many newsrooms have it.', () => glide(520));
await scene('Briefing', 'The day’s five biggest stories. Read them, or press Listen.', async () => { await app.evaluate(() => scrollTo(0, 0)); await app.click('.brief-card'); });
await scene('The full story', 'Whole articles, not snippets. Save, listen or share.', async () => { await app.click('dialog[open] .done:last-child'); await app.click('.topics .chip:has-text("Both Sides")'); await settle(600); await app.click('.row.story'); await settle(3500); });
await scene('Every side', 'How left, center and right covered the same story.', async () => glide(await app.evaluate(() => document.querySelector('.coverage').getBoundingClientRect().top + scrollY - 90)), 2600);
await scene('Saved', 'Kept whole, pictures included. Opens offline.', async () => { await app.click('#save'); await go('#saved'); });
await go('#home');   // still on Both Sides
await scene('Blindspots', 'Stories only one side is telling you.', () => app.click('.topics .chip:has-text("Blindspots")'));
await scene('Search', 'Any word or outlet. Follow it, or mute it.', async () => { await app.click('.topics .chip:has-text("Blindspots")'); await app.click('#search-tab'); await app.fill('#q', 'Canada'); });
await scene('Podcasts', 'Your shows and their newest episodes.', async () => { await app.click('#search-close'); await app.click('.topics .chip:has-text("Podcasts")'); await settle(3000); });
await scene('Up Next', 'Speed, sleep timer, and it keeps playing while you read.', async () => { await app.click('.row.story'); await settle(1500); await app.click('.episode.cue .go'); await settle(1200); });
await go('#feeds');
await scene('Local news', 'Pick your city, follow its newsrooms.', () => app.evaluate(() => scrollTo(0, 100)));
await scene('Your feeds', 'Paste any address. Bring your list from another reader.', () => glide(620));
await app.evaluate(() => entries.filter((e) => !e.audio && e.source in Coverage.OUTLETS).filter((e, i, all) => all.filter((x) => x.source === e.source).indexOf(e) < 2).forEach((e) => Library.markRead(e)));   // a week's reading, so the bar has something to show
await go('#settings');
await scene('Your reading', 'Which way the news you open leans.', () => app.evaluate(() => scrollTo(0, 330)));
await scene('Your way', 'Text size, themes, a compact list.', () => glide(820));
await go('#home');
await scene('Light and dark', 'iPhone, iPad, Mac, Watch and the web. 19 languages.', async () => { await app.evaluate(() => { document.getElementById('q').value = ''; renderEntries(); scrollTo(0, 0); }); await page.emulateMedia({ colorScheme: 'dark' }); }, 2800);
await browser.close(); server.close();

const list = path.join(dir, 'list.txt');
writeFileSync(list, frames.map(([f, ms]) => `file '${f}'\nduration ${ms / 1000}`).join('\n') + `\nfile '${frames.at(-1)[0]}'\n`);
mkdirSync(path.join(root, 'docs'), { recursive: true });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-vf', 'scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=200:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', '-fps_mode', 'vfr', path.join(root, 'docs/tour.gif')]);
console.log(frames.length, 'frames', dir);
process.exit(0);
