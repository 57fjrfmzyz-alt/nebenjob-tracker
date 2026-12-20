const KEY = 'nebenjob-tracker';
const BACKUP = KEY + '-backup';
const CELEBRATED_KEY = KEY + '-celebrated';
const GOALS = [20, 300];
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

function countTo(el, to, format) {
  const from = Number(el.dataset.value) || 0;
  el.dataset.value = to;
  cancelAnimationFrame(el.raf);
  if (calm() || from === to) { el.textContent = format(to); return; }
  const start = performance.now();
  const step = now => {
    const t = Math.min(1, (now - start) / 800);
    el.textContent = format(from + (to - from) * (1 - (1 - t) ** 3));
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
      li.animate([{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: EASE });
    } else {
      const dy = top - li.getBoundingClientRect().top;
      if (dy) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 400, easing: EASE });
    }
  });
}

function slide(delta) {
  if (calm()) return;
  for (const el of [$('month-title'), $('meter'), $('entries')]) {
    el.classList.remove('slide-next', 'slide-prev');
    void el.offsetWidth; // Animation neu starten
    el.classList.add(delta > 0 ? 'slide-next' : 'slide-prev');
  }
}

/* ---------- Erfolg ---------- */

const fx = $('fx');
const ctx = fx.getContext('2d');
let particles = [];
let lastFrame = 0;

function confetti(x, y, n, { angle = -Math.PI / 2, spread = 1.4, power = 1 } = {}) {
  if (!particles.length) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    fx.width = innerWidth * dpr;
    fx.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lastFrame = performance.now();
    requestAnimationFrame(tick);
  }
  const css = getComputedStyle(document.documentElement);
  const colors = [css.getPropertyValue('--accent').trim(), css.getPropertyValue('--text').trim(), '#8a8a8a'];
  for (let i = 0; i < n; i++) {
    const a = angle + (Math.random() - .5) * spread;
    const v = (7 + Math.random() * 9) * power;
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      w: 4 + Math.random() * 4, h: 7 + Math.random() * 7,
      r: Math.random() * 6.3, vr: (Math.random() - .5) * .35,
      color: colors[i % 3], life: 0, max: 80 + Math.random() * 70,
    });
  }
}

function tick(now) {
  const dt = Math.min(3, (now - lastFrame) / 16.7); // gleiche Geschwindigkeit bei 60 und 120 Hz
  lastFrame = now;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  particles = particles.filter(p => p.life < p.max && p.y < innerHeight + 40);
  for (const p of particles) {
    p.life += dt;
    p.vx *= .985 ** dt;
    p.vy = p.vy * .985 ** dt + .32 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.r += p.vr * dt;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, (p.max - p.life) / 25));
    ctx.translate(p.x, p.y);
    ctx.rotate(p.r);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.life * .12 + p.r)));
    ctx.restore();
  }
  if (particles.length) requestAnimationFrame(tick);
  else ctx.clearRect(0, 0, innerWidth, innerHeight);
}

let toastTimer;
function toast(title, sub, big) {
  const t = $('toast');
  $('toast-title').textContent = title;
  $('toast-sub').textContent = sub;
  t.classList.toggle('big', big);
  t.classList.remove('show');
  void t.offsetWidth;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), big ? 4200 : 3000);
}

function restart(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function celebrate(goal, monthEur) {
  const big = goal === 300;
  toast(`Ziel ${goal} € erreicht`, `${$('month-title').textContent} · ${eur.format(monthEur)}`, big);
  if (calm()) return;
  restart($('g' + goal), 'hit');
  const bar = $('b' + goal).getBoundingClientRect();
  confetti(bar.right - 8, bar.top, big ? 140 : 60, { power: big ? 1.15 : .9 });
  if (big) {
    restart($('burst'), 'go');
    const y = innerHeight * .9;
    confetti(0, y, 70, { angle: -Math.PI / 3, spread: .7, power: 1.5 });
    confetti(innerWidth, y, 70, { angle: -Math.PI * 2 / 3, spread: .7, power: 1.5 });
  }
}

function checkGoals(monthEur, delay) {
  const due = goalsToCelebrate(celebrated, month, monthEur, GOALS);
  if (!due.length) return;
  celebrated.push(...due.map(g => `${month}:${g}`));
  saveCelebrated();
  // Erreicht man beide Ziele auf einmal, gibt es die große Feier.
  setTimeout(() => celebrate(Math.max(...due), monthEur), calm() ? 0 : delay);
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

function render({ rows = 'none', celebrateDelay = 900 } = {}) {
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

  for (const goal of GOALS) {
    const p = progress(monthEur, goal);
    const bar = $('b' + goal);
    getComputedStyle(bar.querySelector('.fill')).transform; // Startwert festhalten, damit der Balken sich sichtbar füllt
    bar.style.setProperty('--p', p);
    bar.classList.toggle('zero', p === 0);
    bar.setAttribute('aria-valuenow', Math.round(p));
    const done = monthEur >= goal;
    const wasDone = $('g' + goal).classList.contains('done');
    $('g' + goal).classList.toggle('done', done);
    const rest = $('r' + goal);
    if (done) {
      rest.dataset.value = 0;
      if (!wasDone) rest.innerHTML = CHECK + 'Ziel erreicht'; // statischer Text
    } else {
      if (wasDone || !rest.firstChild) rest.textContent = '';
      countTo(rest, goal - monthEur, v => `noch ${eur.format(v)}`);
    }
  }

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

  checkGoals(monthEur, celebrateDelay);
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

function openSheet() {
  $('entry-form').classList.add('open');
  $('backdrop').classList.add('show');
  void $('entry-form').offsetHeight; // sichtbar machen, bevor das Feld den Fokus bekommt
  $('platform').focus({ preventScroll: true });
}

function closeSheet() {
  if (!$('entry-form').classList.contains('open')) return;
  $('entry-form').classList.remove('open');
  $('backdrop').classList.remove('show');
  $('open-sheet').focus({ preventScroll: true });
}

$('open-sheet').onclick = openSheet;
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
  if (isSheet()) closeSheet();
  else $('hours').focus();
  render({ rows: 'flip', celebrateDelay: 500 });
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

load();
$('rate').value = state.rate;
$('date').value = todayLocal();
render({ rows: 'stagger' });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* ohne Offline-Modus geht die App trotzdem */ });
}
