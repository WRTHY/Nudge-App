// The focus screen: while a focus session runs, the app steps back and a public-domain painting is
// painted in, stroke by stroke, as the time runs down. Broad strokes spread out from the middle
// first, finer ones keep refining what is there, and the last stretch settles into the painting
// itself. Its name is the reward at the end.
// The controls stay hidden until you move the mouse; Esc (or "Show app") steps back to the app.
// With no painting on disk yet (first run offline), it paints a colour study of its own.

/** The three passes, as at a 720 pixel wide canvas (scaled to the real one): count, width and length ranges. */
export const PASSES = [
  { n: 700, w: [14, 22], len: [34, 70] },
  { n: 2600, w: [7, 12], len: [18, 40] },
  { n: 9000, w: [2.5, 5], len: [7, 18] },
];
/** Every stroke is down by this share of the session; the painting itself then settles in on top. */
export const STROKES_BY = 0.92;
/** From here to the end, the real painting fades in over the strokes. */
export const SETTLE_FROM = 0.7;

/** A small seeded random number generator (mulberry32), so a session keeps its strokes. */
export function seeded(seed) {
  let a = (Math.floor(Math.abs(Number(seed) || 0)) % 4294967296) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth value noise on a coarse grid, 0..1, so the spreading edge is organic rather than a ring. */
function noiseField(rand, cells = 4) {
  const g = Array.from({ length: (cells + 1) * (cells + 1) }, rand);
  const at = (i, j) => g[j * (cells + 1) + i];
  const sm = (t) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = Math.min(cells - 1e-9, Math.max(0, u * cells)), y = Math.min(cells - 1e-9, Math.max(0, v * cells));
    const i = Math.floor(x), j = Math.floor(y), fx = sm(x - i), fy = sm(y - j);
    const top = at(i, j) * (1 - fx) + at(i + 1, j) * fx;
    const bot = at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx;
    return top * (1 - fy) + bot * fy;
  };
}

/**
 * Plan the strokes for a w x h canvas. sample(u, v) gives the painting at that spot (0..1 across and
 * down) as { r, g, b, gx, gy }: its colour and the way its brightness slopes. Strokes run across the
 * slope, along the forms, as a painter's would. Each stroke gets a time `at` (0..1): broad strokes
 * from the middle out first, finer ones following behind. Sorted by time.
 */
export function planStrokes({ w, h, seed, sample, passes = PASSES }) {
  const rand = seeded(seed);
  const noise = noiseField(rand);
  const k = Math.max(w, h) / 720;
  const between = ([lo, hi]) => (lo + rand() * (hi - lo)) * k;
  const list = [];
  passes.forEach((pass, layer) => {
    for (let i = 0; i < pass.n; i++) {
      const u = rand(), v = rand();
      const px = sample(u, v);
      const angle = Math.atan2(px.gy, px.gx) + Math.PI / 2 + (rand() - 0.5) * 0.5;
      const half = between(pass.len) / 2;
      const fromMiddle = Math.hypot(u - 0.5, v - 0.5) / Math.SQRT1_2;
      const at = 0.55 * (0.35 * noise(u, v) + 0.65 * fromMiddle) + 0.25 * layer + 0.1 * rand();
      const jitter = () => (rand() - 0.5) * 14;
      const ch = (c) => Math.round(Math.min(255, Math.max(0, c * 255 + jitter())));
      list.push({ at, x: u * w, y: v * h, dx: Math.cos(angle) * half, dy: Math.sin(angle) * half, width: between(pass.w), color: `rgb(${ch(px.r)},${ch(px.g)},${ch(px.b)})` });
    }
  });
  list.sort((a, b) => a.at - b.at);
  const last = list.length ? list[list.length - 1].at : 1;
  for (const st of list) st.at /= last || 1;
  return list;
}

/** How many of the (time-sorted) strokes are down at progress p. */
export function strokesDue(strokes, p) {
  const t = Math.min(1, Math.max(0, Number(p) || 0)) / STROKES_BY;
  if (t <= 0) return 0;
  let lo = 0, hi = strokes.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (strokes[m].at <= t) lo = m + 1; else hi = m; }
  return lo;
}

/** How much of the real painting shows over the strokes at progress p: none until SETTLE_FROM, all at the end. */
export function settle(p) {
  const x = Math.min(1, Math.max(0, ((Number(p) || 0) - SETTLE_FROM) / (1 - SETTLE_FROM)));
  return (x * x * (3 - 2 * x)) ** 1.5;
}

/** Colour fields for the offline study, picked by the session so a session keeps its painting. */
export const STUDIES = [
  { name: 'Dusk over water', bg: '#1d1a2f', fields: ['#e07a5f', '#3d405b', '#f2cc8f'] },
  { name: 'Orchard in rain', bg: '#1f2a24', fields: ['#81b29a', '#4a6151', '#e9d8a6'] },
  { name: 'Late studio', bg: '#24161c', fields: ['#9b2226', '#bb3e03', '#e9c46a'] },
  { name: 'Winter harbour', bg: '#101b26', fields: ['#457b9d', '#a8dadc', '#1d3557'] },
  { name: 'Violet hour', bg: '#191427', fields: ['#7b5ea7', '#f4a6b7', '#2d1e4a'] },
];
export const studyFor = (seed) => STUDIES[Math.abs(Math.floor(Number(seed) || 0)) % STUDIES.length];

/** Paint a soft-edged colour-field study (in the manner of the colour-field painters) to a data URL. */
function paintStudy(study, seed) {
  const c = document.createElement('canvas');
  c.width = 1200; c.height = 800;
  const g = c.getContext('2d');
  let r = (Number(seed) || 1) % 2147483647;
  const rand = () => { r = (r * 48271) % 2147483647; return r / 2147483647; };
  g.fillStyle = study.bg;
  g.fillRect(0, 0, 1200, 800);
  const bands = [[70, 60, 1060, 330], [70, 420, 1060, 150], [70, 600, 1060, 140]];
  bands.forEach(([x, y, w, h], i) => {
    g.save();
    g.filter = `blur(${5 + rand() * 4}px)`;
    g.globalAlpha = 0.9;
    g.fillStyle = study.fields[i % study.fields.length];
    g.fillRect(x + rand() * 20, y + rand() * 14, w - rand() * 30, h - rand() * 16);
    g.restore();
  });
  // a little canvas grain so it reads as paint, not a gradient
  const img = g.getImageData(0, 0, 1200, 800);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 14;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.9);
}

const mmss = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function createCover({ api, root, getSettings, heroButton }) {
  let shownFor = null;  // startedAt of the session the cover belongs to
  let hiddenFor = null; // startedAt of a session where you stepped back to the app
  let piece = null;     // { title, artist, date, src, study }
  let idle = 0;
  let current = null;
  let focus = null;     // { img, w, h, paint, strokes, laid, drawn }

  /** Size the canvas to the painting, read it at low resolution, and plan this session's strokes. */
  function makeFocus(img, seed) {
    const canvas = $('.cv-art');
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    canvas.width = w; canvas.height = h;
    const sheet = (cw = w, ch = h) => Object.assign(document.createElement('canvas'), { width: cw, height: ch });
    const sharp = sheet();
    sharp.getContext('2d').drawImage(img, 0, 0, w, h);
    // A small, softened copy to pick colours and stroke directions from.
    const sw = Math.max(2, Math.round(w * 360 / Math.max(w, h))), sh = Math.max(2, Math.round(h * 360 / Math.max(w, h)));
    const small = sheet(sw, sh).getContext('2d', { willReadFrequently: true });
    small.filter = 'blur(1.5px)';
    small.drawImage(img, 0, 0, sw, sh);
    const px = small.getImageData(0, 0, sw, sh).data;
    const lum = (x, y) => {
      const i = (Math.min(sh - 1, Math.max(0, y)) * sw + Math.min(sw - 1, Math.max(0, x))) * 4;
      return 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    };
    const sample = (u, v) => {
      const x = Math.min(sw - 1, Math.floor(u * sw)), y = Math.min(sh - 1, Math.floor(v * sh)), i = (y * sw + x) * 4;
      return { r: px[i] / 255, g: px[i + 1] / 255, b: px[i + 2] / 255, gx: lum(x + 2, y) - lum(x - 2, y), gy: lum(x, y + 2) - lum(x, y - 2) };
    };
    const strokes = planStrokes({ w, h, seed, sample });
    // The bare canvas: near black, with a faint weave so it reads as a surface, not a hole.
    const paint = sheet();
    const g = paint.getContext('2d');
    g.fillStyle = '#17151b';
    g.fillRect(0, 0, w, h);
    const rand = seeded(seed + 1);
    g.globalAlpha = 0.05;
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = rand() < 0.5 ? '#ffffff' : '#000000';
      g.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1);
    }
    g.globalAlpha = 1;
    g.lineCap = 'round';
    return { img: sharp, w, h, paint, strokes, laid: 0, drawn: -1 };
  }

  /** Lay down every stroke that is due, then let the painting itself settle in over the last stretch. */
  function drawFocus(p) {
    const fc = focus;
    const due = strokesDue(fc.strokes, p);
    const fade = settle(p);
    const key = `${due}|${Math.round(fade * 400)}`;
    if (key === fc.drawn) return;
    fc.drawn = key;
    const pg = fc.paint.getContext('2d');
    for (; fc.laid < due; fc.laid++) { // strokes once laid stay, even if +10 min pulls the progress back
      const st = fc.strokes[fc.laid];
      pg.strokeStyle = st.color;
      pg.lineWidth = st.width;
      pg.beginPath();
      pg.moveTo(st.x - st.dx, st.y - st.dy);
      pg.lineTo(st.x + st.dx, st.y + st.dy);
      pg.stroke();
    }
    const g = $('.cv-art').getContext('2d');
    g.globalAlpha = 1;
    g.drawImage(fc.paint, 0, 0);
    if (fade > 0) { g.globalAlpha = fade; g.drawImage(fc.img, 0, 0); g.globalAlpha = 1; }
  }

  root.innerHTML = `
    <div class="cv-ambient" aria-hidden="true"></div>
    <div class="cv-top"><span class="cv-task"></span><span class="cv-round"></span></div>
    <figure class="cv-frame"><canvas class="cv-art" data-testid="cover-art" role="img" aria-label="A painting, being painted in stroke by stroke"></canvas></figure>
    <div class="cv-bottom">
      <b class="cv-time" data-testid="cover-time"></b>
      <p class="cv-caption" data-testid="cover-caption"></p>
      <div class="cv-actions" data-testid="cover-actions"></div>
    </div>`;
  const $ = (s) => root.querySelector(s);

  const on = () => getSettings().artFocus !== false;
  const wanted = (f) => !!f && f.kind !== 'break' && on() && hiddenFor !== f.startedAt;

  function actions(f) {
    const pomo = !!getSettings().pomodoro;
    const brk = f.round % 4 === 0 ? 15 : 5;
    const list = f.finished
      ? [...(pomo ? [['break', `Take a ${brk} min break`, 'primary']] : []), ['extend', 'Keep going, +10 min', pomo ? 'secondary' : 'primary'], ['stop', 'Stop here', 'ghost']]
      : [['pause', f.paused ? 'Resume' : 'Pause', f.paused ? 'primary' : 'secondary'], ['extend', '+10 min', 'secondary'], ['stop', 'Stop (still counts)', 'ghost']];
    return `${list.map(([f2, label, cls]) => `<button type="button" class="${cls}" data-cv="${f2}">${label}</button>`).join('')}
      <button type="button" class="ghost cv-back" data-cv="back" title="Back to the app (Esc). The timer keeps running.">Show app</button>`;
  }

  async function load(f) {
    piece = null;
    focus = null;
    $('.cv-art').classList.remove('ready');
    let got = null;
    try { got = await api.art.next(); } catch { got = null; }
    if (shownFor !== f.startedAt) return; // a newer session took over while we waited
    if (got && got.src) piece = got;
    else { const study = studyFor(f.startedAt / 1000); piece = { title: study.name, artist: 'A colour study painted by Nudge', date: '', src: paintStudy(study, f.startedAt), study: true }; }
    const img = new Image();
    img.onload = () => {
      if (shownFor !== f.startedAt) return;
      focus = makeFocus(img, f.startedAt);
      $('.cv-art').classList.add('ready');
      paint(current || f);
    };
    img.src = piece.src;
    $('.cv-ambient').style.backgroundImage = `url("${piece.src}")`;
    root.dataset.source = piece.study ? 'study' : 'museum';
  }

  function caption(f) {
    if (!piece) return '';
    if (!f.finished) return f.paused ? 'Paused' : '';
    return `<span class="cv-title"></span>${piece.artist ? ' <span class="cv-by"></span>' : ''}${piece.study ? '' : '<span class="cv-credit">Art Institute of Chicago, public domain</span>'}`;
  }

  function paint(f) {
    const left = Math.max(0, f.endsAt - (f.pausedAt ?? Date.now())); // a paused clock stands still
    const p = f.finished ? 1 : 1 - left / Math.max(1, f.endsAt - f.startedAt);
    root.style.setProperty('--cv-p', String(Math.round(p * 100) / 100));
    if (focus) drawFocus(p);
    $('.cv-time').textContent = f.finished ? `${f.minutes} minutes done` : mmss(left);
    root.classList.toggle('cv-done', !!f.finished);
    root.classList.toggle('cv-paused', !f.finished && !!f.paused);
  }

  function render(f) {
    $('.cv-task').textContent = f.title;
    $('.cv-round').textContent = getSettings().pomodoro ? `Round ${f.round || 1}` : '';
    $('.cv-actions').innerHTML = actions(f);
    const cap = $('.cv-caption');
    cap.innerHTML = caption(f);
    if (f.finished && piece) {
      cap.querySelector('.cv-title').textContent = piece.title;
      const by = cap.querySelector('.cv-by');
      if (by) by.textContent = `${piece.artist}${piece.date ? `, ${piece.date}` : ''}`;
    }
    paint(f);
  }

  /** Called with the current timer whenever the app renders. */
  function update(f) {
    current = f;
    if (!wanted(f)) {
      root.hidden = true;
      document.body.classList.remove('covered');
      if (!f) { shownFor = null; hiddenFor = null; }
      return;
    }
    const fresh = shownFor !== f.startedAt;
    shownFor = f.startedAt;
    root.hidden = false;
    document.body.classList.add('covered');
    render(f);
    if (fresh) { load(f); wake(); }
  }

  function tick() { if (current && !root.hidden) paint(current); }

  // Controls fade in when you move the mouse and out again after a few quiet seconds.
  function wake() {
    root.classList.add('awake');
    clearTimeout(idle);
    idle = setTimeout(() => root.classList.remove('awake'), 3000);
  }
  root.addEventListener('mousemove', wake);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cv]');
    if (!b) return;
    if (b.dataset.cv === 'back') { hide(); return; }
    heroButton(b.dataset.cv); // the Up next card owns what each one does
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden) hide(); });

  function hide() { if (current) hiddenFor = current.startedAt; update(current); }
  function show() { hiddenFor = null; update(current); }

  return { update, tick, show, isOpen: () => !root.hidden };
}
