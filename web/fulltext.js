// The whole article when a feed only sends a summary: fetch the page through /feed and keep the paragraphs of its
// main block (the <article> or <main> with the most text) as plain text, and the photos in its figures between them,
// so nothing from the page runs or styles the reader. Same rule as FullText.swift. Uses reader.js's current and dateText.

// The first of a figure's picture addresses that is a real picture: https, never a lazy loader's stand-in.
function figurePicture(candidates, base) {
  for (var i = 0; i < candidates.length; i++) {
    try {
      var u = new URL(candidates[i], base);
      if (/^https?:$/.test(u.protocol) && !/placeholder|spacer/i.test(u.href)) return u.href.replace(/^http:/, 'https:');
    } catch (e) {}
  }
  return '';
}

// One picture at any size has one key, so the lead photo does not show again in the story.
function pictureKey(url) {
  var path = '';
  try { path = new URL(HiRes.upsize(url)).pathname; } catch (e) {}
  if (!/\.(jpe?g|png|gif|webp|avif)$/i.test(path)) return url;   // a resizer: only its query tells pictures apart
  return path.replace(/^\/(ace\/\w+|news)\/\d+\//, '/').replace(/\.webp$/, '').replace(/-\d+x\d+(\.\w+)$/, '$1');
}

// The story in order: { text } for a paragraph, { src } for a photo.
function articleBlocks(html, base, lead) {
  var doc = new DOMParser().parseFromString(html, 'text/html');   // inert: no scripts run, no pictures load
  var blocks = function (root) {
    return Array.prototype.map.call(root.querySelectorAll('p, figure'), function (n) {
      if (n.tagName === 'FIGURE') {
        var from = [];
        n.querySelectorAll('img').forEach(function (i) { from.push(i.getAttribute('data-src'), i.getAttribute('data-lazy-src'), i.getAttribute('src')); });
        return { text: '', src: figurePicture(from.filter(Boolean), base) };
      }
      return { text: n.closest('figure') ? '' : n.textContent.replace(/\s+/g, ' ').trim() };   // a caption is not a paragraph
    }).filter(function (b) { return b.src || b.text.length > 60; });
  };
  // menus, sidebars, footers and sign-up blurbs are not the story; neither is any line the page repeats
  doc.querySelectorAll('nav, aside, footer, header, form, [class*="newsletter"], [class*="related"], [class*="promo"]')
    .forEach(function (n) { n.remove(); });
  var seen = {};
  blocks(doc.body).forEach(function (b) { seen[b.text] = (seen[b.text] || 0) + 1; });
  var once = function (list) { return list.filter(function (b) { return b.src || seen[b.text] === 1; }); };
  var size = function (list) { return list.reduce(function (n, b) { return n + b.text.length; }, 0); };
  var best = [];
  doc.querySelectorAll('article, main').forEach(function (n) { var b = once(blocks(n)); if (size(b) > size(best)) best = b; });
  if (!best.length) best = once(blocks(doc.body));
  while (best.length && best[best.length - 1].src) best.pop();   // pictures after the last paragraph are other stories' cards
  var shown = {};
  if (lead) shown[pictureKey(lead)] = true;
  return best.filter(function (b) { var k = b.src && pictureKey(b.src); return !k || (!shown[k] && (shown[k] = true)); });
}

function fillFullText(e, body, meta) {
  if (readingTime(body.textContent)) return;   // the feed already sent the story
  fetch('/feed?url=' + encodeURIComponent(e.url)).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
    if (!html || current !== e) return;
    var lead = body.parentNode && body.parentNode.querySelector('img.lead');
    var found = articleBlocks(html, e.url, lead && e.image), time = readingTime(found.map(function (b) { return b.text; }).join(' '));
    if (!time) {   // no article body (a paper's abstract page, a repo): the page's own summary, when it says enough
      var d = new DOMParser().parseFromString(html, 'text/html').querySelector('meta[property="og:description"], meta[name="description"]');
      var text = d && (d.getAttribute('content') || '').replace(/\s+/g, ' ').trim();
      if (!text || text.split(' ').length < 25) return;
      found = [{ text: text }];
    }
    body.innerHTML = '';
    found.forEach(function (b) {
      var p = body.appendChild(el('p', '', b.text));
      if (!b.src) return;
      var pic = el('img'); pic.alt = ''; pic.referrerPolicy = 'no-referrer';
      pic.onerror = function () { p.remove(); };
      pic.src = b.src; p.appendChild(pic);
    });
    meta.textContent = [e.source, dateText(e.date, 'long'), time].filter(Boolean).join(' · ');
  }).catch(function () {});
}
