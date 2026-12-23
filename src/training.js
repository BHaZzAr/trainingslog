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
// Sätze bis Versagen (fail) haben nur ein Gewicht. Sie werden dokumentiert, zählen aber nicht für Ziel und Auswertung.
export const workSets = (entry) => doneSets(entry).filter((s) => !s.fail);
export const failSets = (entry) => doneSets(entry).filter((s) => s.fail);
export const failSet = (w) => ({ w, r: null, done: false, fail: true });
export const entryId = (machineId, date) => `${machineId}_${date}`;

// Abgehakte Einträge eines Geräts, neueste zuerst
export const historyOf = (entries, machineId) =>
  Object.values(entries)
    .filter((e) => e.machineId === machineId && doneSets(e).length)
    .sort((a, b) => b.date.localeCompare(a.date));

export const lastBefore = (entries, machineId, date) =>
  historyOf(entries, machineId).find((e) => e.date < date && workSets(e).length) ?? null;

export const lastFailBefore = (entries, machineId, date) =>
  historyOf(entries, machineId).find((e) => e.date < date && failSets(e).length) ?? null;

const fill = (sets, count) => {
  const out = sets.map((s) => ({ w: s.w, r: s.r, done: false }));
  while (out.length < count) out.push(out.length ? { ...out.at(-1) } : { w: null, r: null, done: false });
  return out;
};

// Vorbelegung: Werte vom letzten Mal, noch nicht abgehakt
export const startSets = (machine, last, lastFail = null) =>
  !last && lastFail ? failSets(lastFail).map((s) => failSet(s.w)) : fill(workSets(last), machine.sets);

// Alle geplanten Sätze am oberen Ende -> mehr Gewicht, sonst je Satz eine Wiederholung mehr
export function goal(machine, last) {
  const done = workSets(last);
  if (!done.length) return null;
  if (done.length >= machine.sets && done.every((s) => s.r >= machine.repMax)) {
    return { kind: 'weight', sets: done.map((s) => ({ w: round(s.w + machine.step), r: machine.repMin, done: false })) };
  }
  const next = done.map((s) => ({ w: s.w, r: s.r < machine.repMax ? s.r + 1 : s.r, done: false }));
  return { kind: 'reps', sets: fill(next, machine.sets) };
}

export function describe(sets) {
  const fails = sets.filter((s) => s.fail);
  if (fails.length) {
    return [describe(sets.filter((s) => !s.fail)), ...fails.map((s) => `${num(s.w)}\u00a0kg bis\u00a0Versagen`)].filter(Boolean).join(', ');
  }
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

export const formatDay = (date) =>
  new Date(`${date}T12:00`).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

// Ein Training umfasst alle Geräte eines Tages. workouts enthält Name, Ort, Beginn und Ende dazu.
export const emptyWorkout = (date) => ({ id: date, date, name: '', place: '', start: '', end: '', finished: false });

export const clock = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// "11:00", "12:25" -> "1 Std. 25 Min.", auch über Mitternacht
export function duration(start, end) {
  if (!start || !end) return '';
  const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const total = (minutes(end) - minutes(start) + 1440) % 1440;
  const [h, m] = [Math.floor(total / 60), total % 60];
  return [h && `${h} Std.`, (m || !h) && `${m} Min.`].filter(Boolean).join(' ');
}

export function timeSpan({ start, end }) {
  if (start && end) return `${start} bis ${end} Uhr, ${duration(start, end)}`;
  return start ? `Beginn ${start} Uhr` : end ? `Ende ${end} Uhr` : '';
}
export function trainings(state) {
  const days = {};
  const day = (date) => (days[date] ??= { ...emptyWorkout(date), ...state.workouts[date], entries: [] });
  for (const e of Object.values(state.entries)) if (doneSets(e).length && state.machines[e.machineId]) day(e.date).entries.push(e);
  for (const w of Object.values(state.workouts)) if (w.name || w.place) day(w.date);
  // Reihenfolge, in der die Geräte trainiert wurden. Ältere Einträge ohne Angabe stehen vorn.
  for (const d of Object.values(days)) d.entries.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return Object.values(days).sort((a, b) => b.date.localeCompare(a.date));
}

export const summary = (n) => `${n} ${n === 1 ? 'Gerät' : 'Geräte'}`;

// Bisherige Orte (place) oder Namen (name), der häufigste zuerst, bei Gleichstand der zuletzt benutzte
export function byUse(workouts, field) {
  const uses = new Map();
  for (const w of Object.values(workouts)) {
    const value = w[field];
    if (!value) continue;
    const u = uses.get(value) ?? { value, count: 0, last: '' };
    uses.set(value, { value, count: u.count + 1, last: w.date > u.last ? w.date : u.last });
  }
  return [...uses.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).map((u) => u.value);
}

const DEFAULT_NAMES = ['Beine', 'Oberkörper', 'Push', 'Pull', 'Ganzkörper'];
export function nameOptions(workouts) {
  const used = byUse(workouts, 'name');
  return [...used, ...DEFAULT_NAMES.filter((n) => !used.some((u) => nameKey(u) === nameKey(n)))];
}

// Geräte aus dem letzten Training mit demselben Namen
export function machinesLastTime(state, name, date) {
  if (!name) return [];
  const last = trainings(state).find((x) => x.date < date && x.entries.length && nameKey(x.name) === nameKey(name));
  return (last?.entries ?? []).map((e) => state.machines[e.machineId]);
}

// Rückt eine Übung im Training um step Plätze und gibt nur die geänderten Einträge zurück.
// Später begonnene Übungen bekommen einen Zeitstempel und landen damit weiter am Ende.
export function reorder(entries, index, step) {
  const next = [...entries];
  const [moved] = next.splice(index, 1);
  next.splice(index + step, 0, moved);
  return next.map((e, i) => ({ ...e, order: i + 1 })).filter((e) => entries.find((x) => x.id === e.id).order !== e.order);
}

// Verschiebt ein ganzes Training. null, wenn am Zieltag schon eins steht.
export function planMove(state, from, to) {
  if (trainings(state).some((x) => x.date === to)) return null;
  const old = Object.values(state.entries).filter((e) => e.date === from);
  return {
    remove: old.map((e) => e.id),
    entries: old.map((e) => ({ ...e, id: entryId(e.machineId, to), date: to })),
    workout: state.workouts[from] ? { ...state.workouts[from], id: to, date: to } : null,
  };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const validTime = (v) => (/^\d\d:\d\d$/.test(v ?? '') ? v : '');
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
    const order = isNum(e.order) ? { order: e.order } : {};
    const old = state.entries[id];
    if (doneSets(old).length) {
      if (old.order == null && isNum(e.order)) entries.push({ ...old, ...order });
      continue;
    }
    const sets = e.sets.map((s) => (s?.fail === true
      ? { ...failSet(isNum(s.w) ? s.w : null), done: s.done === true && isNum(s.w) }
      : { w: isNum(s?.w) ? s.w : null, r: isNum(s?.r) ? s.r : null, done: s?.done === true && isNum(s.w) && isNum(s.r) }));
    entries.push({ id, machineId, date: e.date, sets, ...order });
  }
  const workouts = [];
  for (const w of data.workouts ?? []) {
    if (!/^\d{4}-\d\d-\d\d$/.test(w?.date) || ![w.name, w.place, w.start, w.end].every((v) => v == null || typeof v === 'string')) throw new Error('Die Sicherung enthält ein beschädigtes Training.');
    const old = { ...emptyWorkout(w.date), ...state.workouts?.[w.date] };
    const merged = {
      ...old,
      name: old.name || (w.name ?? '').trim().slice(0, 40),
      place: old.place || (w.place ?? '').trim().slice(0, 60),
      start: old.start || validTime(w.start),
      end: old.end || validTime(w.end),
    };
    merged.finished = old.finished || (w.finished === true && merged.end !== '' && merged.end === w.end);
    if (['name', 'place', 'start', 'end'].some((k) => merged[k] !== old[k])) workouts.push(merged);
  }
  return { machines, entries, workouts };
}
