// Footer band: Bugle's things in a row (the bugle mark, three feeds running into one, a newspaper, a feed, a globe, a bookmark), cut like a line
// engraving in plain 2D canvas. Faint rules run across the band; inside the glyphs they thicken, and thicken again on
// the edge facing away from the light, so the glyphs look cut into the page. The row slides past slowly and
// loops: it is drawn once per size and theme, and CSS moves it (band-slide), so nothing is redrawn while it runs.
// Same engraving as the Hermes landing (hermes/landing/footer-band.js); only the glyphs differ.
(function () {
  var band = document.querySelector('.word-band'), canvas = band && band.querySelector('canvas');
  if (!canvas) return;

  // Each glyph is drawn white on a 100 unit square.
  var GLYPHS = [
    function (c) { // the mark: the bugle on the icon (brand/mark.svg at 1/10 scale, a touch larger, as wide as its neighbours)
      c.save(); c.translate(50, 50); c.scale(1.1, 1.1); c.translate(-51, -49.5);
      c.lineWidth = 7.5; c.beginPath(); c.ellipse(40, 56.4, 14.8, 9.2, 0, 0, 7); c.stroke();
      c.beginPath(); c.moveTo(23.6, 44.2); c.lineTo(56, 44.2); c.bezierCurveTo(69, 43.4, 78, 39.4, 83.2, 33);
      c.lineTo(83.2, 61.4); c.bezierCurveTo(78, 55, 69, 51, 56, 50.2); c.lineTo(23.6, 50.2); c.closePath(); c.fill();
      c.beginPath(); c.roundRect(19.2, 42.6, 5.6, 9.2, 2.2); c.fill();
      c.restore();
    },
    function (c) { // every feed, one timeline: three lines running into one (the mark before the bugle)
      c.lineWidth = 9; c.lineCap = 'round'; c.beginPath();
      c.moveTo(16, 28); c.bezierCurveTo(37, 28, 37, 50, 58, 50);
      c.moveTo(16, 50); c.lineTo(58, 50);
      c.moveTo(16, 72); c.bezierCurveTo(37, 72, 37, 50, 58, 50);
      c.moveTo(58, 50); c.lineTo(86, 50); c.stroke();
    },
    function (c) { // newspaper: masthead bar and two columns cut out of the page
      c.beginPath(); c.roundRect(16, 20, 68, 60, 4); c.fill();
      c.globalCompositeOperation = 'destination-out';
      c.fillRect(22, 27, 56, 9);
      for (var y = 42; y <= 70; y += 7) { c.fillRect(22, y, 24, 3); c.fillRect(54, y, 24, 3); }
      c.globalCompositeOperation = 'source-over';
    },
    function (c) { // feed: a dot and two waves
      c.beginPath(); c.arc(26, 74, 8, 0, 7); c.fill();
      c.lineWidth = 10; c.lineCap = 'round';
      [28, 48].forEach(function (r) { c.beginPath(); c.arc(22, 78, r, -Math.PI / 2, 0); c.stroke(); });
    },
    function (c) { // globe: the world's news
      c.lineWidth = 6;
      c.beginPath(); c.arc(50, 50, 32, 0, 7); c.stroke();
      c.beginPath(); c.ellipse(50, 50, 13, 32, 0, 0, 7); c.stroke();
      c.beginPath(); c.moveTo(18, 50); c.lineTo(82, 50); c.moveTo(24, 34); c.lineTo(76, 34); c.moveTo(24, 66); c.lineTo(76, 66); c.stroke();
    },
    function (c) { // bookmark: saved for later
      c.beginPath(); c.moveTo(32, 16); c.lineTo(68, 16); c.lineTo(68, 86); c.lineTo(50, 70); c.lineTo(32, 86); c.closePath(); c.fill();
    }
  ];
  // One row of glyphs, evenly spaced. `step` is whole pixels so one full set lands on a pixel and the loop has no seam.
  function grid(h) {
    var cell = h * 0.8, step = Math.round(cell * 1.35);
    return { cell: cell, step: step, set: step * GLYPHS.length };
  }
  function paint(c, w, h, colour) {
    var g = grid(h);
    for (var i = 0; i * g.step < w; i++) {
      c.save(); c.translate(i * g.step + (g.step - g.cell) / 2, (h - g.cell) / 2); c.scale(g.cell / 100, g.cell / 100);
      c.fillStyle = c.strokeStyle = colour; GLYPHS[i % GLYPHS.length](c); c.restore();
    }
  }

  var ctx = canvas.getContext('2d');
  if (!ctx) return;
  function layer(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  // Horizontal rules `t` px thick, one every `pitch` px, kept only where `mask` is drawn (everywhere when null).
  function rules(w, h, pitch, t, colour, mask) {
    var c = layer(w, h), x = c.getContext('2d');
    x.fillStyle = colour;
    for (var y = 0; y < h; y += pitch) x.fillRect(0, Math.round(y + (pitch - t) / 2), w, Math.max(1, Math.round(t)));
    if (mask) { x.globalCompositeOperation = 'destination-in'; x.drawImage(mask, 0, 0); }
    return c;
  }
  var drawnW = 0;
  function draw() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), view = Math.round(band.clientWidth * dpr), h = Math.round(band.clientHeight * dpr);
    if (!view || !h) return;
    var set = grid(h).set, w = view + set;
    drawnW = view; canvas.width = w; canvas.height = h;
    canvas.style.width = w / dpr + 'px';
    band.style.setProperty('--band-set', -set / dpr + 'px');
    var colour = getComputedStyle(band).color, pitch = Math.min(5 * dpr, Math.max(3 * dpr, grid(h).cell / 22)), s = Math.max(2, h * 0.014);
    var glyphs = layer(w, h); paint(glyphs.getContext('2d'), w, h, '#fff');
    // the shadow side: glyph pixels whose neighbour down and right is outside the glyph (light from the top left)
    var shade = layer(w, h), sc = shade.getContext('2d');
    sc.drawImage(glyphs, 0, 0); sc.globalCompositeOperation = 'destination-out'; sc.drawImage(glyphs, -s, -s);
    ctx.globalAlpha = 0.28; ctx.drawImage(rules(w, h, pitch, dpr * 0.75, colour, null), 0, 0);
    ctx.globalAlpha = 1; ctx.drawImage(rules(w, h, pitch, pitch * 0.32, colour, glyphs), 0, 0);
    ctx.drawImage(rules(w, h, pitch, pitch * 0.6, colour, shade), 0, 0);
    // fade out toward the legal line
    var g = ctx.createLinearGradient(0, h * 0.88, 0, h);
    g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  band.classList.add('live');
  draw();
  // iOS fires resize as the toolbar slides; only a width change needs a redraw
  window.addEventListener('resize', function () { if (Math.round(band.clientWidth * Math.min(window.devicePixelRatio || 1, 2)) !== drawnW) draw(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
})();
