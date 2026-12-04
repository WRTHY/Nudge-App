// The focus screen: while a focus session runs, the app steps back and a public-domain painting
// slowly comes into focus as the time runs down. Its name is the reward at the end.
// The controls stay hidden until you move the mouse; Esc (or "Show app") steps back to the app.
// With no painting on disk yet (first run offline), it paints a colour study of its own.

/** Blur, colour and light for progress p (0..1): a soft wash at the start, the full painting at the end. */
export function revealStyle(p) {
  const x = Math.min(1, Math.max(0, Number(p) || 0));
  const ease = 1 - (1 - x) ** 2; // most of the change early, the last details settle slowly
  return {
    blur: Math.round((1 - ease) * 36 * 10) / 10,
    saturate: Math.round((0.12 + 0.88 * ease) * 100) / 100,
    bright: Math.round((0.55 + 0.45 * ease) * 100) / 100,
    scale: Math.round((1.08 - 0.08 * ease) * 1000) / 1000,
  };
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

  root.innerHTML = `
    <div class="cv-ambient" aria-hidden="true"></div>
    <div class="cv-top"><span class="cv-task"></span><span class="cv-round"></span></div>
    <figure class="cv-frame"><img class="cv-art" alt=""></figure>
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
      : [['extend', '+10 min', 'secondary'], ['stop', 'Stop (still counts)', 'ghost']];
    return `${list.map(([f2, label, cls]) => `<button type="button" class="${cls}" data-cv="${f2}">${label}</button>`).join('')}
      <button type="button" class="ghost cv-back" data-cv="back" title="Back to the app (Esc). The timer keeps running.">Show app</button>`;
  }

  async function load(f) {
    piece = null;
    $('.cv-art').removeAttribute('src');
    let got = null;
    try { got = await api.art.next(); } catch { got = null; }
    if (shownFor !== f.startedAt) return; // a newer session took over while we waited
    if (got && got.src) piece = got;
    else { const study = studyFor(f.startedAt / 1000); piece = { title: study.name, artist: 'A colour study painted by Nudge', date: '', src: paintStudy(study, f.startedAt), study: true }; }
    $('.cv-art').src = piece.src;
    $('.cv-ambient').style.backgroundImage = `url("${piece.src}")`;
    root.dataset.source = piece.study ? 'study' : 'museum';
    paint(f);
  }

  function caption(f) {
    if (!piece) return '';
    if (!f.finished) return 'A painting comes into focus as you work.';
    return `<span class="cv-title"></span>${piece.artist ? ' <span class="cv-by"></span>' : ''}${piece.study ? '' : '<span class="cv-credit">Art Institute of Chicago, public domain</span>'}`;
  }

  function paint(f) {
    const left = Math.max(0, f.endsAt - Date.now());
    const p = f.finished ? 1 : 1 - left / Math.max(1, f.endsAt - f.startedAt);
    const st = revealStyle(p);
    root.style.setProperty('--cv-blur', `${st.blur}px`);
    root.style.setProperty('--cv-sat', String(st.saturate));
    root.style.setProperty('--cv-bright', String(st.bright));
    root.style.setProperty('--cv-scale', String(st.scale));
    $('.cv-time').textContent = f.finished ? `${f.minutes} minutes done` : mmss(left);
    root.classList.toggle('cv-done', !!f.finished);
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
