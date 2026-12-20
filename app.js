const KEY = 'nebenjob-tracker';
const BACKUP = KEY + '-backup';
const CELEBRATED_KEY = KEY + '-celebrated';
const EASE = 'cubic-bezier(.22, 1, .36, 1)';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => reduceMotion.matches;

const $ = id => document.getElementById(id);
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const usd = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'USD' });
const num = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const amount = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="check" d="M20 6 9 17l-5-5"/></svg>';
const count = n => `${n} ${n === 1 ? 'Eintrag' : 'Einträge'}`;

let state = { rate: 0.92, entries: [] };
let month = todayLocal().slice(0, 7);
let celebrated = [];

/* ---------- Speichern ---------- */

function warn(msg) {
  $('warning').textContent = msg;
  $('warning').hidden = false;
}

function load() {
  let raw;
  try {
    raw = localStorage.getItem(KEY);
    celebrated = JSON.parse(localStorage.getItem(CELEBRATED_KEY)) || [];
    if (!Array.isArray(celebrated)) celebrated = [];
  } catch {
    if (raw === undefined) {
      warn('Der Browser erlaubt hier keinen Speicher. Einträge gehen beim Schließen verloren.');
      return;
    }
    celebrated = [];
  }
  if (raw === null) return;
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data.entries) || !(data.rate > 0)) throw new Error('falsche Form');
    state = data;
  } catch {
    try {
      // Ein vorhandenes Backup nie überschreiben.
      if (localStorage.getItem(BACKUP) === null) localStorage.setItem(BACKUP, raw);
      warn(`Die gespeicherten Daten waren beschädigt und wurden unter „${BACKUP}“ gesichert. Die App startet leer.`);
    } catch {
      warn('Die gespeicherten Daten waren beschädigt und konnten nicht gesichert werden. Die App startet leer. Deine nächste Änderung überschreibt sie.');
    }
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    warn('Speichern fehlgeschlagen (Speicher voll oder privater Modus). Die Daten bleiben nur bis zum Schließen der Seite erhalten.');
  }
}

function saveCelebrated() {
  try { localStorage.setItem(CELEBRATED_KEY, JSON.stringify(celebrated)); } catch { /* nur Komfort */ }
}

/* ---------- Animation: Zahlen, Liste ---------- */

function countTo(el, to, format, duration = 900) {
  const from = Number(el.dataset.value) || 0;
  el.dataset.value = to;
  cancelAnimationFrame(el.raf);
  if (calm() || from === to) { el.textContent = format(to); return; }
  const start = performance.now();
  const step = now => {
    const t = Math.min(1, (now - start) / duration);
    el.textContent = format(from + (to - from) * (1 - (1 - t) ** 4));
    if (t < 1) el.raf = requestAnimationFrame(step);
  };
  el.raf = requestAnimationFrame(step);
}

// FLIP: Zeilen, die sich verschieben, gleiten an ihren neuen Platz; neue Zeilen gleiten herein.
function renderRows(list, rows, mode) {
  const before = new Map([...list.children].map(li => [li.dataset.id, li.getBoundingClientRect().top]));
  list.replaceChildren(...rows);
  if (calm() || mode === 'none') return;
  rows.forEach((li, i) => {
    const top = before.get(li.dataset.id);
    if (mode === 'stagger') {
      li.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
        { duration: 450, delay: Math.min(i, 6) * 50, easing: EASE, fill: 'backwards' });
    } else if (top === undefined) {
      li.animate([{ opacity: 0, transform: 'translateY(-10px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: EASE });
    } else {
      const dy = top - li.getBoundingClientRect().top;
      if (dy) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 420, easing: EASE });
    }
  });
}

function slide(delta) {
  if (calm()) return;
  for (const el of [$('month-title'), $('meter'), $('entries')]) restart(el, delta > 0 ? 'slide-next' : 'slide-prev', 'slide-next', 'slide-prev');
}

function restart(el, cls, ...remove) {
  el.classList.remove(cls, ...remove);
  void el.offsetWidth; // Animation neu starten
  el.classList.add(cls);
}

/* ---------- Konfetti und Feuerwerk (Canvas, ohne Bibliothek) ---------- */

const fx = $('fx');
const ctx = fx.getContext('2d');
const rand = (a, b) => a + Math.random() * (b - a);
const MAX_PARTICLES = matchMedia('(max-width: 640px)').matches ? 550 : 900;
let parts = [];
let spawners = [];
let running = false;
let lastFrame = 0;
let W = innerWidth;
let H = innerHeight;
let dpr = 1;
let palette = null;

function colors() {
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--accent').trim();
  const fg = css.getPropertyValue('--text').trim();
  return { accent, fg, list: [accent, fg, accent, '#8a8a8a', fg] };
}

function startFx() {
  palette = colors(); // getComputedStyle nur einmal, nicht in jedem Bild
  if (running) return;
  dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth;
  H = innerHeight;
  fx.width = W * dpr;
  fx.height = H * dpr;
  running = true;
  lastFrame = performance.now();
  requestAnimationFrame(frame);
}

function paper(x, y, vx, vy, color, kind) {
  if (parts.length >= MAX_PARTICLES) return;
  parts.push({
    kind, x, y, vx, vy, color,
    size: rand(6, 10),
    flip: rand(0, 6.28), flipV: rand(.07, .2),
    rot: rand(0, 6.28), rotV: rand(-.12, .12),
    wob: rand(0, 6.28), wobV: rand(.03, .09),
    life: 0, max: rand(170, 280),
  });
}

// Konfetti-Stoß: Papier, Punkte und Luftschlangen in einem Fächer.
function burst(x, y, n, { angle = -Math.PI / 2, spread = Math.PI * .9, speed = [8, 17] } = {}) {
  startFx();
  const { list } = colors();
  const kinds = ['paper', 'paper', 'paper', 'dot', 'ribbon'];
  for (let i = 0; i < n; i++) {
    const a = angle + rand(-spread / 2, spread / 2);
    const v = rand(...speed);
    paper(x, y, Math.cos(a) * v, Math.sin(a) * v, list[i % list.length], kinds[i % kinds.length]);
  }
}

// Feuerwerk: leuchtende Funken mit Schweif und ein kurzer Lichtblitz.
function firework(x, y, n = 64) {
  startFx();
  const { accent, fg } = colors();
  parts.push({ kind: 'flash', x, y, life: 0, max: 26, color: accent });
  for (let i = 0; i < n && parts.length < MAX_PARTICLES; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-.05, .05);
    const v = rand(2.5, 7.5);
    parts.push({ kind: 'spark', x, y, px: x, py: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color: i % 3 ? accent : fg, life: 0, max: rand(55, 95) });
  }
}

// Konfetti-Regen von oben für `ms` Millisekunden.
function rain(ms, perFrame) {
  startFx();
  spawners.push({ until: performance.now() + ms, perFrame, carry: 0 });
}

function frame(now) {
  const dt = Math.min(3, (now - lastFrame) / 16.667); // gleiche Geschwindigkeit bei 60 und 120 Hz
  lastFrame = now;
  const { list } = palette;
  for (const s of spawners) {
    s.carry += s.perFrame * dt;
    for (; s.carry >= 1; s.carry--) paper(rand(0, W), -20, rand(-1, 1), rand(1, 4), list[Math.floor(rand(0, list.length))], Math.random() < .2 ? 'ribbon' : 'paper');
  }
  spawners = spawners.filter(s => s.until > now);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const glow = document.documentElement.dataset.theme === 'dark' ? 'lighter' : 'source-over';
  const alive = [];
  for (const p of parts) {
    p.life += dt;
    if (p.life > p.max || p.y > H + 60) continue;
    alive.push(p);
    const fade = Math.min(1, (p.max - p.life) / 30);

    if (p.kind === 'flash') {
      const t = p.life / p.max;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = glow;
      const r = 10 + t * 80;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, p.color);
      g.addColorStop(1, 'transparent');
      ctx.globalAlpha = (1 - t) ** 2 * .45; // weicher Lichtschein statt Scheibe
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    if (p.kind === 'spark') {
      p.px = p.x;
      p.py = p.y;
      p.vx *= .955 ** dt;
      p.vy = p.vy * .955 ** dt + .07 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = glow;
      ctx.globalAlpha = fade;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.px - p.vx * 2.5, p.py - p.vy * 2.5);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      continue;
    }

    // Papier: Luftwiderstand, Endgeschwindigkeit, Pendeln und 3D-Drehung
    p.vx *= .965 ** dt;
    p.vy = Math.min(p.vy * .965 ** dt + .22 * dt, 4.5);
    p.wob += p.wobV * dt;
    p.flip += p.flipV * dt;
    p.rot += p.rotV * dt;
    p.x += (p.vx + Math.sin(p.wob) * 1.2) * dt;
    p.y += p.vy * dt;
    const c = Math.cos(p.rot);
    const s = Math.sin(p.rot);
    const tilt = Math.cos(p.flip);
    ctx.setTransform(dpr * c, dpr * s, -dpr * s * tilt, dpr * c * tilt, dpr * p.x, dpr * p.y);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = fade * (tilt > 0 ? 1 : .7); // Rückseite etwas dunkler
    ctx.fillStyle = p.color;
    ctx.strokeStyle = p.color;
    if (p.kind === 'dot') {
      ctx.beginPath();
      ctx.arc(0, 0, p.size * .38, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'ribbon') {
      const L = p.size * 2.6;
      const amp = Math.sin(p.wob * 2) * 3;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-L / 2, 0);
      ctx.bezierCurveTo(-L / 6, amp * 2, L / 6, -amp * 2, L / 2, 0);
      ctx.stroke();
    } else {
      ctx.fillRect(-p.size / 2, -p.size * .3, p.size, p.size * .6);
    }
  }
  parts = alive;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (parts.length || spawners.length) requestAnimationFrame(frame);
  else {
    ctx.clearRect(0, 0, W, H);
    running = false;
  }
}

/* ---------- Etappen feiern ---------- */

const euro0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const BIG_POWER = { 250: 1, 500: 1.35, 750: 1.7 };

function milestoneName(m) {
  if (m.tier === 'abo') return 'Claude-Abo';
  if (m.tier === 'ultra') return `Ultra-Win bei ${euro0.format(m.at)}`;
  if (m.tier === 'big') return `Big Win bei ${euro0.format(m.at)}`;
  return `Etappe ${euro0.format(m.at)}`;
}

let toastTimer;
function toast(title, sub, big) {
  const t = $('toast');
  $('toast-title').textContent = title;
  $('toast-sub').textContent = sub;
  t.classList.toggle('big', big);
  restart(t, 'show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), big ? 4500 : 3200);
}

function center(el) {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}

function celebrate(m, monthEur) {
  const title = $('month-title').textContent;
  const next = nextMilestone(monthEur);
  if (m.tier === 'ultra') return showUltra(monthEur);

  if (m.tier === 'abo') toast('Claude-Abo verdient', `${eur.format(ABO)} · ${title}`, false);
  else if (m.tier === 'step') toast(`Etappe ${euro0.format(m.at)} erreicht`, `Als Nächstes: ${milestoneName(next)}`, false);
  else toast(`Big Win · ${euro0.format(m.at)}`, `${title} · als Nächstes ${milestoneName(next)}`, true);
  if (calm()) return;

  restart(document.querySelector('.total'), 'pop');
  const mark = $('ladder-marks').querySelector(`[data-at="${m.at}"]`);
  if (mark) restart(mark, 'pulse');

  if (m.tier === 'abo' || m.tier === 'step') {
    const goal = m.tier === 'abo' ? $('g-abo') : $('g-next');
    restart(goal, 'hit');
    const bar = goal.querySelector('.bar').getBoundingClientRect();
    burst(bar.right - 6, bar.top, m.tier === 'abo' ? 80 : 110, { spread: Math.PI * .8 });
    return;
  }

  // Big Win: je höher die Etappe, desto mehr passiert
  const k = BIG_POWER[m.at] || 1.2;
  restart($('burst'), 'go');
  restart($('meter'), 'glow');
  const [x, y] = center($('total'));
  burst(x, y, 130 * k, { spread: Math.PI * 1.7, speed: [8, 18] });
  setTimeout(() => {
    burst(0, H * .92, 80 * k, { angle: -Math.PI / 3, spread: .7, speed: [14, 24] });
    burst(W, H * .92, 80 * k, { angle: -Math.PI * 2 / 3, spread: .7, speed: [14, 24] });
  }, 180);
  for (let i = 0; i < Math.round(2 * k); i++) {
    setTimeout(() => firework(rand(.2, .8) * W, rand(.12, .4) * H, 56), 350 + i * 380);
  }
}

function showUltra(monthEur) {
  const o = $('ultra');
  $('ultra-sub').textContent = `${$('month-title').textContent} · ${eur.format(monthEur)} eingenommen`;
  o.hidden = false;
  o.classList.remove('out');
  $('ultra-amount').dataset.value = 0;
  countTo($('ultra-amount'), 1000, v => Math.round(v).toLocaleString('de-DE'), 1800);
  $('ultra-close').focus({ preventScroll: true });
  if (calm()) return;
  restart($('burst'), 'go');
  setTimeout(() => {
    burst(0, innerHeight * .95, 150, { angle: -Math.PI / 3, spread: .8, speed: [16, 27] });
    burst(innerWidth, innerHeight * .95, 150, { angle: -Math.PI * 2 / 3, spread: .8, speed: [16, 27] });
  }, 250);
  [0, 450, 900, 1400, 2000, 2700, 3400].forEach((t, i) => setTimeout(() => {
    for (let j = 0; j < (i % 2 ? 2 : 3); j++) firework(rand(.12, .88) * innerWidth, rand(.12, .5) * innerHeight, 70);
  }, t));
  rain(4200, 5);
}

function closeUltra() {
  const o = $('ultra');
  if (o.hidden) return;
  o.classList.add('out');
  setTimeout(() => { o.hidden = true; o.classList.remove('out'); }, 350);
}

function checkMilestones(monthEur, delay) {
  const due = milestonesToCelebrate(celebrated, month, monthEur);
  if (!due.length) return;
  celebrated.push(...due.map(m => `${month}:${m.at}`));
  saveCelebrated();
  const m = strongest(due);
  setTimeout(() => celebrate(m, monthEur), calm() ? 0 : delay);
}

/* ---------- Balken und Skala ---------- */

function setBar(bar, p) {
  bar.style.setProperty('--p', p);
  bar.classList.toggle('zero', p === 0);
  bar.setAttribute('aria-valuenow', Math.round(p));
}

function buildLadder() {
  const marks = $('ladder-marks');
  const labels = $('ladder-labels');
  for (const m of milestones(0)) {
    const dot = document.createElement('span');
    dot.className = `mark tier-${m.tier}`; // eigener Präfix, damit .ultra (Overlay) nicht greift
    dot.dataset.at = m.at;
    dot.style.setProperty('--x', `${m.at / ULTRA * 100}%`);
    marks.append(dot);
    if (m.tier === 'big' || m.tier === 'ultra') {
      const label = document.createElement('span');
      label.dataset.at = m.at;
      label.textContent = m.tier === 'ultra' ? euro0.format(m.at) : m.at;
      label.style.setProperty('--x', `${m.at / ULTRA * 100}%`);
      labels.append(label);
    }
  }
}

let nextTimer;
let firstPaint = true;
function renderMilestones(monthEur, grow) {
  if (firstPaint) {
    void document.body.offsetWidth; // Startwert 0 festhalten, damit sich die Balken beim Laden sichtbar füllen
    firstPaint = false;
  }
  // Balken 1: Claude-Abo
  const aboDone = monthEur >= ABO;
  const wasDone = $('g-abo').classList.contains('done');
  setBar($('b-abo'), progress(monthEur, ABO));
  $('g-abo').classList.toggle('done', aboDone);
  const rest = $('r-abo');
  if (aboDone) {
    rest.dataset.value = 0;
    if (!wasDone) rest.innerHTML = CHECK + 'Verdient'; // statischer Text
  } else {
    if (wasDone || !rest.firstChild) rest.textContent = '';
    countTo(rest, ABO - monthEur, v => `noch ${eur.format(v)}`);
  }

  // Balken 2: nächste Etappe. Wird eine Etappe erreicht, läuft der Balken voll und startet neu.
  const next = nextMilestone(monthEur);
  const start = segmentStart(monthEur);
  const p = Math.min(100, (monthEur - start) / (next.at - start) * 100);
  const bar = $('b-next');
  const lastStart = bar.dataset.start === undefined ? start : Number(bar.dataset.start);
  bar.dataset.start = start;
  const show = () => {
    $('n-next').textContent = milestoneName(next);
    countTo($('r-next'), next.at - monthEur, v => `noch ${eur.format(v)}`);
  };
  clearTimeout(nextTimer);
  if (grow && start > lastStart && !calm()) {
    setBar(bar, 100);
    nextTimer = setTimeout(() => {
      bar.classList.add('reset');
      setBar(bar, 0);
      void bar.offsetWidth;
      bar.classList.remove('reset');
      setBar(bar, p);
      show();
    }, 950);
  } else {
    setBar(bar, p);
    show();
  }

  // Skala bis 1000 €
  $('ladder-fill').style.setProperty('--p', Math.min(100, monthEur / ULTRA * 100));
  for (const el of document.querySelectorAll('#ladder [data-at]')) el.classList.toggle('on', monthEur >= Number(el.dataset.at));
  $('r-ladder').textContent = monthEur >= ULTRA ? 'Ultra-Win erreicht' : `${amount.format(monthEur)} / ${euro0.format(ULTRA)}`;
}

/* ---------- Anzeige ---------- */

function cell(text, cls) {
  const span = document.createElement('span');
  span.textContent = text;
  if (cls) span.className = cls;
  return span;
}

function entryRow(e) {
  const li = document.createElement('li');
  li.className = 'row';
  li.dataset.id = e.id;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'icon-btn delete';
  btn.innerHTML = TRASH;
  btn.setAttribute('aria-label', `Eintrag vom ${e.date} (${e.platform}) löschen`);
  btn.onclick = () => removeEntry(e, li);
  li.append(
    cell(`${e.date.slice(8, 10)}.${e.date.slice(5, 7)}.`, 'date mono'),
    cell(e.platform, 'platform'),
    cell(`${usd.format(e.usd)} · ${num.format(e.hours)} Std.`, 'sub mono'), // zweite Zeile nur auf dem Handy
    cell(num.format(e.hours), 'num hide-sm'),
    cell(usd.format(e.usd), 'num hide-sm'),
    cell(eur.format(toEur(e.usd, state.rate)), 'num eur'),
    btn,
  );
  li.querySelector('.platform').title = e.platform;
  return li;
}

function render({ rows = 'none', grow = false, celebrateDelay = 900 } = {}) {
  const [y, m] = month.split('-').map(Number);
  $('month-title').textContent = new Date(y, m - 1, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  $('rate-summary').textContent = `1 $ = ${num.format(state.rate)} €`;

  const monthEntries = inMonth(state.entries, month);
  const monthUsd = sumUsd(monthEntries);
  const monthEur = toEur(monthUsd, state.rate);
  const monthHours = monthEntries.reduce((s, e) => s + e.hours, 0);

  countTo($('total'), monthEur, v => amount.format(v));
  $('total-meta').textContent = monthEntries.length
    ? `${usd.format(monthUsd)} · ${num.format(monthHours)} Std. · ${count(monthEntries.length)}`
    : 'Noch nichts in diesem Monat';

  renderMilestones(monthEur, grow);

  const sorted = [...monthEntries].sort((a, b) => b.date.localeCompare(a.date));
  renderRows($('list'), sorted.map(entryRow), rows);
  $('list-empty').hidden = sorted.length > 0;
  $('list-head').hidden = sorted.length === 0;

  const stats = platformStats(state.entries);
  const tbody = $('stats');
  tbody.replaceChildren();
  for (const s of stats) {
    const row = tbody.insertRow();
    const add = (text, cls) => { const td = row.insertCell(); td.textContent = text; if (cls) td.className = cls; return td; };
    add(s.name).title = s.name;
    add(num.format(s.hours), 'num');
    add(usd.format(s.usd), 'num hide-sm');
    add(usd.format(s.usdPerHour), 'num');
    add(eur.format(toEur(s.usdPerHour, state.rate)), 'num');
  }
  $('stats-empty').hidden = stats.length > 0;
  $('stats-table').hidden = stats.length === 0;
  $('platforms').replaceChildren(...stats.map(s => Object.assign(document.createElement('option'), { value: s.name })));

  checkMilestones(monthEur, celebrateDelay);
}

function removeEntry(e, li) {
  if (!confirm(`Eintrag vom ${e.date} (${e.platform}, ${usd.format(e.usd)}) löschen?`)) return;
  const finish = () => {
    state.entries = state.entries.filter(x => x.id !== e.id);
    save();
    render({ rows: 'flip' });
  };
  if (calm()) return finish();
  li.classList.add('leave');
  li.addEventListener('animationend', finish, { once: true });
}

/* ---------- Eingabe ---------- */

const isSheet = () => matchMedia('(max-width: 640px)').matches;

/* ---------- Drehräder für Stunden und Betrag ---------- */

const ITEM = 44; // Zeilenhöhe im Drehrad, wie in style.css

// Haptik: Android kann vibrieren; Safari auf dem iPhone (ab iOS 18) gibt beim Umschalten eines Schalter-Feldes ein kurzes Tick.
const tickLabel = document.createElement('label');
tickLabel.hidden = true;
tickLabel.innerHTML = '<input type="checkbox" switch>'; // statisches Markup
document.body.append(tickLabel);
function tick() {
  if (navigator.vibrate) navigator.vibrate(8);
  else tickLabel.click();
}
const range = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => +(from + i * step).toFixed(2));
const HOURS = [...range(0.5, 12, 0.5), ...range(13, 24, 1)];
const DOLLARS = [...range(1, 50, 1), ...range(55, 200, 5), ...range(210, 500, 10), ...range(525, 1000, 25), ...range(1050, 3000, 50)];

function makeWheel(input, base) {
  const field = input.closest('.field');
  const wheel = field.querySelector('.wheel');
  let values = base;
  let raf = 0;
  let shown = -1;
  let quiet = false;
  const index = () => Math.max(0, Math.min(values.length - 1, Math.round(wheel.scrollTop / ITEM)));
  const mark = () => {
    raf = 0;
    const i = index();
    if (i !== shown && shown >= 0 && !quiet) tick();
    shown = i;
    quiet = false;
    input.value = values[i];
    wheel.querySelector('.sel')?.classList.remove('sel');
    wheel.children[i]?.classList.add('sel');
  };
  // Eine eingetippte Zahl, die nicht im Rad steht, wird einsortiert, damit Rad und Feld übereinstimmen.
  const set = v => {
    values = !(v >= 0) || base.includes(v) ? base : [...base, v].sort((a, b) => a - b);
    wheel.replaceChildren(...values.map(x => Object.assign(document.createElement('div'), { className: 'wheel-item', textContent: num.format(x) })));
    quiet = true;
    wheel.scrollTop = Math.max(0, values.indexOf(v)) * ITEM;
    shown = -1;
    mark();
  };
  wheel.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(mark); }, { passive: true });
  wheel.addEventListener('click', ev => {
    const i = [...wheel.children].indexOf(ev.target);
    if (i < 0) return;
    if (i !== index()) return wheel.scrollTo({ top: i * ITEM, behavior: calm() ? 'auto' : 'smooth' });
    field.classList.add('editing'); // Tippen auf die Mitte: Zahl mit der Tastatur eingeben
    input.focus();
    input.select();
  });
  input.addEventListener('blur', () => {
    if (!field.classList.contains('editing')) return;
    field.classList.remove('editing');
    const v = input.valueAsNumber;
    if (v >= 0) set(+v.toFixed(2));
  });
  input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); input.blur(); } });
  return set;
}
const setHours = makeWheel($('hours'), HOURS);
const setUsd = makeWheel($('usd'), DOLLARS);

// Zuletzt genutzte Plattformen als Chips, damit man meist gar nicht tippen muss
function recentPlatforms() {
  const seen = new Map();
  for (const e of [...state.entries].sort((a, b) => b.date.localeCompare(a.date))) {
    const k = e.platform.toLowerCase();
    if (!seen.has(k)) seen.set(k, e);
  }
  return [...seen.values()].slice(0, 5);
}

function markChip() {
  const v = $('platform').value.trim().toLowerCase();
  for (const c of $('chips').children) c.classList.toggle('on', c.textContent.toLowerCase() === v);
}

function renderChips() {
  $('chips').replaceChildren(...recentPlatforms().map(e => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'chip', textContent: e.platform });
    b.onclick = () => {
      $('platform').value = e.platform;
      setHours(e.hours); // Stunden und Betrag vom letzten Eintrag dieser Plattform als Startwert
      setUsd(e.usd);
      markChip();
    };
    return b;
  }));
  markChip();
}
$('platform').addEventListener('input', markChip);

/* ---------- Eingabeblatt auf dem Handy ---------- */

// Die Tastatur verdeckt den unteren Teil des Bildschirms; das Blatt rückt um genau diese Höhe nach oben.
const vv = window.visualViewport;
function fitSheet() {
  const kb = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
  $('entry-form').style.setProperty('--kb', `${Math.round(kb)}px`);
}
vv?.addEventListener('resize', fitSheet);
vv?.addEventListener('scroll', fitSheet);

function openSheet() {
  const last = recentPlatforms()[0];
  if (!$('platform').value && last) $('platform').value = last.platform;
  renderChips();
  $('entry-form').classList.add('open');
  $('backdrop').classList.add('show');
  document.documentElement.classList.add('sheet-open');
  fitSheet();
  setHours($('hours').valueAsNumber >= 0 ? $('hours').valueAsNumber : last ? last.hours : 2);
  setUsd($('usd').valueAsNumber >= 0 ? $('usd').valueAsNumber : last ? last.usd : 20);
  $('sheet-title').focus({ preventScroll: true }); // kein Eingabefeld, also keine Tastatur
}

function closeSheet() {
  if (!$('entry-form').classList.contains('open')) return;
  document.activeElement?.blur();
  $('entry-form').classList.remove('open');
  $('backdrop').classList.remove('show');
  document.documentElement.classList.remove('sheet-open');
  $('open-sheet').focus({ preventScroll: true });
}

$('open-sheet').onclick = openSheet;
$('ultra-close').onclick = closeUltra;
$('ultra').addEventListener('click', ev => { if (ev.target === $('ultra')) closeUltra(); });
$('close-sheet').onclick = closeSheet;
$('backdrop').onclick = closeSheet;

$('entry-form').addEventListener('submit', ev => {
  ev.preventDefault();
  const date = $('date').value;
  const platform = $('platform').value.trim();
  const hours = $('hours').valueAsNumber;
  const value = $('usd').valueAsNumber;
  let error = '';
  if (!date) error = 'Bitte ein Datum angeben.';
  else if (!platform) error = 'Bitte eine Plattform angeben.';
  else if (!(hours > 0)) error = 'Stunden müssen größer als 0 sein.';
  else if (!(value >= 0)) error = 'Der Betrag muss 0 oder größer sein.';
  $('form-error').textContent = error;
  if (error) return;

  state.entries.push({ id: crypto.randomUUID(), date, platform, hours, usd: value });
  save();
  const newMonth = date.slice(0, 7);
  if (newMonth !== month) slide(newMonth > month ? 1 : -1);
  month = newMonth; // neuen Eintrag sichtbar machen
  $('hours').value = '';
  $('usd').value = '';
  if (isSheet()) {
    closeSheet();
    scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); // Gesamtbetrag und Balken sehen, bevor gefeiert wird
  } else $('hours').focus();
  render({ rows: 'flip', grow: true, celebrateDelay: isSheet() ? 850 : 700 });
});

$('rate').addEventListener('change', () => {
  const rate = $('rate').valueAsNumber;
  if (!(rate > 0)) {
    $('rate-error').textContent = 'Der Kurs muss größer als 0 sein. Es gilt weiter der letzte gültige Kurs.';
    $('rate').value = state.rate;
    return;
  }
  $('rate-error').textContent = '';
  state.rate = rate;
  save();
  render();
});

function goMonth(delta) {
  month = shiftMonth(month, delta);
  slide(delta);
  render();
}
$('prev-month').onclick = () => goMonth(-1);
$('next-month').onclick = () => goMonth(1);

/* ---------- Einstellungen, Export, Import ---------- */

document.addEventListener('click', ev => {
  if (!$('settings').contains(ev.target)) $('settings').open = false;
});
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape') return;
  closeUltra();
  if ($('settings').open) {
    $('settings').open = false;
    $('settings').querySelector('summary').focus();
  }
  closeSheet();
});

function dataMsg(text, isError = false) {
  $('data-msg').textContent = text;
  $('data-msg').classList.toggle('error', isError);
}

$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([exportJson(state)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `nebenjob-tracker-${todayLocal()}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  dataMsg(`${count(state.entries.length)} exportiert`);
};

$('import').onclick = () => $('import-file').click();
$('import-file').addEventListener('change', async () => {
  const file = $('import-file').files[0];
  $('import-file').value = ''; // dieselbe Datei soll erneut wählbar sein
  if (!file) return;
  let data;
  try {
    data = parseBackup(await file.text());
  } catch (err) {
    dataMsg(`Import abgebrochen: ${err.message}`, true);
    return;
  }
  const question = `${count(data.entries.length)} und den Kurs ${num.format(data.rate)} € aus „${file.name}“ laden?\n\n`
    + `Deine aktuellen Daten (${count(state.entries.length)}) und der Kurs werden dabei ersetzt. Exportiere sie vorher, wenn du sie behalten willst.`;
  if (!confirm(question)) return;
  state = data;
  save();
  $('rate').value = state.rate;
  $('rate-error').textContent = '';
  dataMsg(`${count(data.entries.length)} importiert`);
  render({ rows: 'stagger' });
});

// Darstellung: themeChoice und applyTheme kommen aus dem Skript im <head>.
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => applyTheme(themeChoice));
for (const radio of document.querySelectorAll('input[name="theme"]')) {
  radio.checked = radio.value === themeChoice;
  radio.addEventListener('change', () => {
    themeChoice = radio.value;
    applyTheme(themeChoice);
    try { localStorage.setItem(KEY + '-theme', themeChoice); } catch { /* nur Komfort */ }
  });
}

/* ---------- Start ---------- */

buildLadder();
load();
$('rate').value = state.rate;
$('date').value = todayLocal();
render({ rows: 'stagger' });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* ohne Offline-Modus geht die App trotzdem */ });
}
