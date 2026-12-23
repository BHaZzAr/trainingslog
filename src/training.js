// Reine Funktionen ohne Oberfläche und Speicher, getestet in test/.

export const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const nameKey = (s) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de');
export const round = (n) => Math.round(n * 100) / 100;
export const num = (n) => (n == null ? '' : String(round(n)).replace('.', ','));

// "52,5" -> 52.5; Leeres oder Ungültiges -> null
export function parseNum(text, { integer = false } = {}) {
  const t = String(text).trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$|^\d+\.$|^\.\d+$/.test(t)) return null;
  const n = Number(t);
  if (n > 9999) return null;
  return integer ? Math.round(n) : round(n);
}

export const doneSets = (entry) => (entry?.sets ?? []).filter((s) => s.done);
export const entryId = (machineId, date) => `${machineId}_${date}`;

// Abgehakte Einträge eines Geräts, neueste zuerst
export const historyOf = (entries, machineId) =>
  Object.values(entries)
    .filter((e) => e.machineId === machineId && doneSets(e).length)
    .sort((a, b) => b.date.localeCompare(a.date));

export const lastBefore = (entries, machineId, date) =>
  historyOf(entries, machineId).find((e) => e.date < date) ?? null;

const fill = (sets, count) => {
  const out = sets.map((s) => ({ w: s.w, r: s.r, done: false }));
  while (out.length < count) out.push(out.length ? { ...out.at(-1) } : { w: null, r: null, done: false });
  return out;
};

// Vorbelegung: Werte vom letzten Mal, noch nicht abgehakt
export const startSets = (machine, last) => fill(doneSets(last), machine.sets);

// Alle geplanten Sätze am oberen Ende -> mehr Gewicht, sonst je Satz eine Wiederholung mehr
export function goal(machine, last) {
  const done = doneSets(last);
  if (!done.length) return null;
  if (done.length >= machine.sets && done.every((s) => s.r >= machine.repMax)) {
    return { kind: 'weight', sets: done.map((s) => ({ w: round(s.w + machine.step), r: machine.repMin, done: false })) };
  }
  const next = done.map((s) => ({ w: s.w, r: s.r < machine.repMax ? s.r + 1 : s.r, done: false }));
  return { kind: 'reps', sets: fill(next, machine.sets) };
}

export function describe(sets) {
  if (!sets.length) return '';
  const w = sets[0].w;
  if (!sets.every((s) => s.w === w)) return sets.map((s) => `${num(s.w)}\u00a0kg\u00a0×\u00a0${s.r}`).join(', ');
  if (sets.every((s) => s.r === sets[0].r)) return `${sets.length} × ${sets[0].r} mit ${num(w)} kg`;
  return `${sets.map((s) => s.r).join(' / ')} mit ${num(w)} kg`;
}

export function daysAgo(date, today) {
  const n = Math.round((Date.parse(today) - Date.parse(date)) / 864e5);
  if (n === 0) return 'heute';
  if (n === 1) return 'gestern';
  if (n > 1 && n < 14) return `vor ${n} Tagen`;
  return formatDate(date);
}
export const formatDate = (date) => date.split('-').reverse().join('.');

const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const validId = (v) => typeof v === 'string' && /^[\w-]{1,80}$/.test(v);

// Sicherung prüfen und ermitteln, was davon noch fehlt. Vorhandenes bleibt unverändert.
export function planImport(data, state) {
  if (data?.app !== 'trainingslog' || !Array.isArray(data.machines) || !Array.isArray(data.entries)) {
    throw new Error('Das ist keine Sicherung aus dieser App.');
  }
  const byName = new Map(Object.values(state.machines).map((m) => [nameKey(m.name), m.id]));
  const ids = new Map();
  const machines = [];
  for (const m of data.machines) {
    if (!validId(m?.id) || typeof m.name !== 'string' || !m.name.trim() || ![m.sets, m.repMin, m.repMax, m.step].every(isNum)) {
      throw new Error('Die Sicherung enthält ein beschädigtes Gerät.');
    }
    const existing = state.machines[m.id] ? m.id : byName.get(nameKey(m.name));
    ids.set(m.id, existing ?? m.id);
    if (existing) continue;
    byName.set(nameKey(m.name), m.id);
    machines.push({ id: m.id, name: m.name, note: String(m.note ?? ''), sets: m.sets, repMin: m.repMin, repMax: m.repMax, step: m.step });
  }
  const entries = [];
  for (const e of data.entries) {
    const machineId = ids.get(e?.machineId);
    if (!machineId || !/^\d{4}-\d\d-\d\d$/.test(e.date) || !Array.isArray(e.sets)) throw new Error('Die Sicherung enthält einen beschädigten Eintrag.');
    const id = entryId(machineId, e.date);
    if (doneSets(state.entries[id]).length) continue;
    const sets = e.sets.map((s) => ({ w: isNum(s?.w) ? s.w : null, r: isNum(s?.r) ? s.r : null, done: s?.done === true && isNum(s.w) && isNum(s.r) }));
    entries.push({ id, machineId, date: e.date, sets });
  }
  return { machines, entries };
}
