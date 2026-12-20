// Reine Rechenfunktionen ohne DOM. Als globale Funktionen, weil ES-Module über file:// blockiert werden.

function todayLocal(d = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// "2026-12", +1 → "2027-01"
function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  return todayLocal(new Date(y, m - 1 + delta, 1)).slice(0, 7);
}

// Textvergleich statt Date-Objekt: kein Zeitzonenfehler.
function inMonth(entries, month) {
  return entries.filter(e => e.date.slice(0, 7) === month);
}

function sumUsd(entries) {
  return entries.reduce((s, e) => s + e.usd, 0);
}

function toEur(usd, rate) {
  return Math.round(usd * rate * 100) / 100;
}

function progress(eur, goal) {
  return goal > 0 ? Math.min(100, (eur / goal) * 100) : 0;
}

// Gruppiert ohne Groß-/Kleinschreibung; angezeigt wird die zuerst verwendete Schreibweise.
function platformStats(entries) {
  const groups = new Map();
  for (const e of entries) {
    const key = e.platform.trim().toLowerCase();
    const g = groups.get(key) || { name: e.platform.trim(), hours: 0, usd: 0 };
    g.hours += e.hours;
    g.usd += e.usd;
    groups.set(key, g);
  }
  return [...groups.values()].map(g => ({ ...g, usdPerHour: g.hours > 0 ? g.usd / g.hours : 0 }));
}

// Prüft eine importierte Datei. Wirft einen Error mit verständlicher Meldung, sonst { rate, entries }.
function parseBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('Die Datei ist kein gültiges JSON.'); }
  if (!data || !Array.isArray(data.entries)) throw new Error('In der Datei fehlt die Liste der Einträge.');
  if (!(Number.isFinite(data.rate) && data.rate > 0)) throw new Error('Die Datei enthält keinen gültigen Kurs.');
  const seen = new Set();
  const entries = data.entries.map((e, i) => {
    const ok = e && /^\d{4}-\d{2}-\d{2}$/.test(e.date)
      && typeof e.platform === 'string' && e.platform.trim()
      && Number.isFinite(e.hours) && e.hours > 0
      && Number.isFinite(e.usd) && e.usd >= 0;
    if (!ok) throw new Error(`Eintrag ${i + 1} ist ungültig.`);
    // Doppelte ids würden beim Löschen mehrere Einträge treffen.
    const id = typeof e.id === 'string' && e.id && !seen.has(e.id) ? e.id : crypto.randomUUID();
    seen.add(id);
    return { id, date: e.date, platform: e.platform.trim(), hours: e.hours, usd: e.usd };
  });
  return { rate: data.rate, entries };
}

function exportJson(state) {
  return JSON.stringify({ rate: state.rate, entries: state.entries }, null, 2);
}

// Jedes Ziel wird pro Monat nur einmal gefeiert. celebrated enthält Schlüssel wie "2026-12:20".
function goalsToCelebrate(celebrated, month, eur, goals) {
  return goals.filter(g => eur >= g && !celebrated.includes(`${month}:${g}`));
}
