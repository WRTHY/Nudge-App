// The focus screen: while a focus session runs, the app steps back and a public-domain painting comes
// into focus from the centre outwards as the time runs down. Its name is the reward at the end.
// The controls stay hidden until you move the mouse; Esc (or "Show app") steps back to the app.
// With no painting on disk yet (first run offline), it paints a colour study of its own.

/** How wide the soft edge between the sharp centre and the blurred rest is, as a share of the reach. */
export const FEATHER = 0.4;

/**
 * Share of a rectangle inside an ellipse of its own shape, centred on it, whose radius r is measured
 * in "corner units" (r = 1 just touches the corners). The same for any aspect ratio.
 */
export function areaInside(r) {
  const p = Math.max(0, Number(r) || 0) * Math.SQRT2; // radius on a [-1, 1] square
  if (p >= Math.SQRT2) return 1;
  if (p <= 1) return Math.PI * p * p / 4;
  return Math.sqrt(p * p - 1) + (p * p / 2) * (Math.PI / 2 - 2 * Math.acos(1 / p));
}

/**
 * Where the half-sharp line sits at progress p (0..1), in corner units: placed so the share of the
 * painting in focus grows evenly with time (not racing out early, as a plain growing circle would).
 * At the start the soft edge sits wholly inside the centre point, so the whole painting begins
 * obscured; the corners clear exactly at the end.
 */
export function revealRadius(p, feather = FEATHER) {
  const x = Math.min(1, Math.max(0, Number(p) || 0));
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (areaInside(m) < x) lo = m; else hi = m; }
  return lo * (1 + feather / 2) - (1 - x) * feather / 2;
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
  let focus = null;     // { img, w, h, soft, mask, layer, drawn }

  /** Size the canvas to the painting and make the soft, out-of-focus version the sharp centre grows over. */
  function makeFocus(img) {
    const canvas = $('.cv-art');
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    canvas.width = w; canvas.height = h;
    const sheet = () => Object.assign(document.createElement('canvas'), { width: w, height: h });
    const soft = sheet();
    const g = soft.getContext('2d');
    const blur = Math.round(Math.max(w, h) / 45);
    g.filter = `blur(${blur}px) saturate(.55) brightness(.42)`;
    // overdraw past the edges so the blur doesn't pull dark in from outside the frame
    g.drawImage(img, -blur * 2, -blur * 2, w + blur * 4, h + blur * 4);
    const sharp = sheet();
    sharp.getContext('2d').drawImage(img, 0, 0, w, h);
    return { img: sharp, w, h, soft, mask: sheet(), drawn: -1 };
  }

  /** The sharp painting, seen through a soft-edged oval the shape of the frame, over the blurred one. */
  function drawFocus(p) {
    const fc = focus;
    const r = p >= 1 ? Infinity : revealRadius(p);
    const key = Math.round((p >= 1 ? 2 : r) * 2000); // skip redraws too small to see
    if (key === fc.drawn) return;
    fc.drawn = key;
    const g = $('.cv-art').getContext('2d');
    g.globalCompositeOperation = 'source-over';
    if (r === Infinity) { g.drawImage(fc.img, 0, 0); return; }
    const outer = r + FEATHER / 2;
    if (outer <= 0) { g.drawImage(fc.soft, 0, 0); return; } // nothing in focus yet: all obscured
    const m = fc.mask.getContext('2d');
    m.globalCompositeOperation = 'source-over';
    m.clearRect(0, 0, fc.w, fc.h);
    m.save();
    m.translate(fc.w / 2, fc.h / 2);
    m.scale(fc.w / 2 * Math.SQRT2, fc.h / 2 * Math.SQRT2);
    const inner = Math.max(0, r - FEATHER / 2) / outer;
    const grad = m.createRadialGradient(0, 0, 0, 0, 0, outer);
    grad.addColorStop(0, '#000');
    grad.addColorStop(inner, '#000');
    for (let k = 1; k <= 8; k++) { // a smoothstep falloff: no visible line anywhere on the edge
      const t = k / 8;
      grad.addColorStop(inner + (1 - inner) * t, `rgba(0,0,0,${1 - t * t * (3 - 2 * t)})`);
    }
    m.fillStyle = grad;
    m.fillRect(-1.5, -1.5, 3, 3);
    m.restore();
    m.globalCompositeOperation = 'source-in';
    m.drawImage(fc.img, 0, 0);
    g.drawImage(fc.soft, 0, 0);
    g.drawImage(fc.mask, 0, 0);
  }

  root.innerHTML = `
    <div class="cv-ambient" aria-hidden="true"></div>
    <div class="cv-top"><span class="cv-task"></span><span class="cv-round"></span></div>
    <figure class="cv-frame"><canvas class="cv-art" data-testid="cover-art" role="img" aria-label="A painting, coming into focus from the centre"></canvas></figure>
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
      focus = makeFocus(img);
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
