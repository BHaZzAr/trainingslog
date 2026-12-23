import { h, render } from 'preact';
import { useEffect, useReducer, useState } from 'preact/hooks';
import htm from 'htm';
import * as store from './store.js';
import * as t from './training.js';

const html = htm.bind(h);
const { state } = store;
const go = (path) => { location.hash = path; };

function useRerender() {
  const [, force] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    const visible = () => document.visibilityState === 'visible' && force();
    const route = () => { scrollTo(0, 0); force(); };
    const off = store.subscribe(force);
    addEventListener('hashchange', route);
    document.addEventListener('visibilitychange', visible); // neuer Tag, wenn die App offen blieb
    force();
    return () => { off(); removeEventListener('hashchange', route); document.removeEventListener('visibilitychange', visible); };
  }, []);
}

function App() {
  useRerender();
  const error = state.error && html`<div class="error" role="alert"><span>${state.error}</span><button onClick=${() => store.setError(null)}>Schließen</button></div>`;
  const update = state.update && html`<div class="error update" role="status"><span>Es gibt eine neue Version der App.</span><button onClick=${() => location.reload()}>Laden</button></div>`;
  return html`${update}${error}<${Page} />`;
}

// Liste, aus der ein Gerät geöffnet wurde. Dorthin führt der Zurück-Pfeil.
let origin = '/geraete';

function Page() {
  if (state.phase === 'loading') return html`<main class="center"><p class="muted">Lädt …</p></main>`;
  if (state.phase === 'failed') return html`<main class="center"><p>Die App konnte nicht starten. Lade die Seite neu.</p></main>`;
  if (state.phase === 'login') return html`<${Login} />`;
  const [page, id, sub] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (page === 'geraete' || page === 't') origin = location.hash.slice(1);
  if (page === 'neu') return html`<${MachineForm} key="neu" name=${id ?? ''} date=${sub} />`;
  if (page === 'geraete') return html`<${Machines} />`;
  if (page === 'trainings') return html`<${Trainings} />`;
  if (page === 't' && /^\d{4}-\d\d-\d\d$/.test(id ?? '') && id <= t.isoDate()) return html`<${Training} key=${id} date=${id} />`;
  if (page === 'mehr') return html`<${More} />`;
  if (page === 'g') {
    const machine = state.machines[id];
    if (!machine) return html`<${Head} title="Gerät nicht gefunden" back="/geraete" /><main />`;
    if (sub === 'bearbeiten') return html`<${MachineForm} key=${id} machine=${machine} />`;
    const today = t.isoDate();
    const date = /^\d{4}-\d\d-\d\d$/.test(sub ?? '') && sub <= today ? sub : today;
    return html`<${Machine} key=${id + date} machine=${machine} date=${date} today=${today} />`;
  }
  return html`<${Start} />`;
}

const Head = ({ title, back, children }) => html`<header>
  ${back != null && html`<a class="icon" href=${'#' + back} aria-label="Zurück"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></a>`}
  <h1>${title}</h1>${children}
</header>`;

const Nav = ({ current, children }) => html`<footer>${children}<nav aria-label="Bereiche">
  ${[['/', 'Start'], ['/geraete', 'Geräte'], ['/trainings', 'Trainings'], ['/mehr', 'Mehr']].map(([path, label]) =>
    html`<a key=${path} href=${'#' + path} aria-current=${current === path ? 'page' : undefined}>${label}</a>`)}
</nav></footer>`;

function Login() {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn, ok) => {
    setBusy(true); setMessage('');
    try { await fn(); setMessage(ok ?? ''); }
    catch (e) {
      setMessage({
        'auth/network-request-failed': 'Keine Verbindung. Zum Anmelden brauchst du Internet.',
        'auth/too-many-requests': 'Zu viele Versuche. Warte ein paar Minuten.',
      }[e.code] ?? 'E-Mail-Adresse oder Passwort stimmt nicht.');
    }
    setBusy(false);
  };
  const submit = (e) => {
    e.preventDefault();
    const f = e.target.elements;
    run(() => store.login(f.email.value.trim(), f.password.value));
  };
  const forgot = (e) => {
    const field = e.target.form.elements.email;
    if (field.reportValidity()) run(() => store.resetPassword(field.value.trim()), 'Falls es das Konto gibt, bekommst du gleich eine E-Mail.');
  };
  return html`<main class="center"><form onSubmit=${submit}>
    <${Dumbbell} /><h1>Trainingslog</h1>
    <label>E-Mail<input name="email" type="email" autocomplete="username" required /></label>
    <label>Passwort<input name="password" type="password" autocomplete="current-password" required /></label>
    <p role="status">${message}</p>
    <button class="primary" disabled=${busy}>Anmelden</button>
    <button type="button" class="link" disabled=${busy} onClick=${forgot}>Passwort vergessen</button>
  </form></main>`;
}

function updateWorkout(date, patch) {
  const next = { ...t.emptyWorkout(date), ...state.workouts[date], ...patch };
  if (next.name || next.place || next.start || next.end) store.put('workouts', next);
  else if (state.workouts[date]) store.remove('workouts', date);
}

// Dropdown mit bisherigen Werten und Knopf für einen neuen
function Choice({ label, newLabel, value, options, maxlength, onPick }) {
  const [adding, setAdding] = useState(false);
  const submit = (e) => {
    e.preventDefault();
    const text = e.target.elements.value.value.trim().replace(/\s+/g, ' ');
    if (!text) return;
    onPick(options.find((o) => t.nameKey(o) === t.nameKey(text)) ?? text);
    setAdding(false);
  };
  return html`<div class="choice">
    <select aria-label=${label} value=${value} onChange=${(e) => onPick(e.target.value)}>
      <option value="">${options.length ? `${label} auswählen` : `Noch kein ${label} gespeichert`}</option>
      ${options.map((o) => html`<option key=${o} value=${o}>${o}</option>`)}</select>
    <button class="secondary" aria-expanded=${adding} onClick=${() => setAdding(!adding)}>${adding ? 'Abbrechen' : newLabel}</button>
    ${adding && html`<form class="wide choice" onSubmit=${submit}>
      <input name="value" aria-label=${newLabel} placeholder=${newLabel} maxlength=${maxlength} autocomplete="off" ref=${(el) => el && !el.dataset.seen && (el.dataset.seen = '1', el.focus())} />
      <button class="primary">Speichern</button></form>`}
  </div>`;
}
const PlaceField = ({ date }) => html`<${Choice} label="Ort" newLabel="Neuer Ort" maxlength="60" value=${state.workouts[date]?.place ?? ''}
  options=${t.byUse(state.workouts, 'place')} onPick=${(place) => updateWorkout(date, { place })} />`;
const NameField = ({ date }) => html`<${Choice} label="Name" newLabel="Neuer Name" maxlength="40" value=${state.workouts[date]?.name ?? ''}
  options=${t.nameOptions(state.workouts)} onPick=${(name) => updateWorkout(date, { name })} />`;

// Erscheint, sobald das heutige Training begonnen hat und noch kein Ort feststeht
let placeSkipped = null;
function PlacePrompt({ date }) {
  const w = state.workouts[date];
  const [, hide] = useState(false);
  if (!w?.start || w.place || placeSkipped === date) return null;
  return html`<aside class="prompt" aria-label="Ort des Trainings"><div class="prompt-head"><strong>Wo trainierst du?</strong>
    <button class="link" onClick=${() => { placeSkipped = date; hide(true); }}>Später</button></div><${PlaceField} date=${date} /></aside>`;
}

function applyImport(data) {
  const plan = t.planImport(data, state);
  plan.machines.forEach((m) => store.put('machines', m));
  plan.entries.forEach((e) => store.put('entries', e));
  plan.workouts.forEach((w) => store.put('workouts', w));
  return plan;
}

function TestData() {
  const data = !state.local && store.testData();
  if (!data) return null;
  const take = () => {
    try { applyImport(data); store.clearTestData(); } catch (e) { store.setError(e.message); }
  };
  const drop = () => { if (confirm('Die Daten aus dem Testbetrieb endgültig löschen?')) store.clearTestData(); };
  return html`<div class="notice"><p>In diesem Browser liegen noch Daten aus dem Testbetrieb (${data.machines.length} Geräte).</p>
    <div class="row"><button class="secondary" onClick=${take}>Übernehmen</button><button class="secondary" onClick=${drop}>Löschen</button></div></div>`;
}

const Notices = () => html`
  ${state.local && html`<p class="notice">Testbetrieb: Deine Daten liegen nur in diesem Browser.</p>`}
  <${TestData} />
  ${state.pending && html`<p class="notice" role="status">Gespeichert auf diesem Gerät. Wird abgeglichen, sobald du Empfang hast.</p>`}`;

const Dumbbell = () => html`<svg class="logo" viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(-35 50 50)">
  <rect x="30" y="45" width="40" height="10" /><rect x="20" y="26" width="13" height="48" rx="4" /><rect x="67" y="26" width="13" height="48" rx="4" />
  <rect x="8" y="34" width="9" height="32" rx="3.5" /><rect x="83" y="34" width="9" height="32" rx="3.5" /></g></svg>`;

const trainingLine = (d) => [t.formatDay(d.date), d.start && `${d.start} Uhr`, d.place || 'Ort offen', t.summary(d.entries.length)].filter(Boolean).join(', ');
const TrainingList = ({ days }) => html`<ul class="list">${days.map((d) => html`<li key=${d.date}><a href=${`#/t/${d.date}`}>
  <strong>${d.name || 'Training ohne Namen'}</strong><span class="muted">${trainingLine(d)}</span></a></li>`)}</ul>`;

function MachineRow({ machine: m }) {
  const last = t.historyOf(state.entries, m.id)[0];
  return html`<li><a href=${`#/g/${m.id}`}><strong>${m.name}</strong>
    <span class="muted">${last ? `${t.describe(t.doneSets(last))}, ${t.daysAgo(last.date, t.isoDate())}` : 'Noch nicht trainiert'}</span></a></li>`;
}

function Start() {
  const today = t.isoDate();
  const days = t.trainings(state);
  const now = days.find((d) => d.date === today);
  const earlier = days.filter((d) => d.date !== today).slice(0, 3);
  return html`<header><${Dumbbell} /><h1>Trainingslog</h1></header><main>
    <${Notices} />
    <section class="today"><h2>Heute</h2>
      <p class="big">${now ? now.name || 'Training ohne Namen' : 'Noch kein Training'}</p>
      <p class="muted">${now ? trainingLine(now) : t.formatDay(today)}</p>
      <a class="primary" href=${`#/t/${today}`}>${!now ? 'Training starten' : now.finished ? 'Training ansehen' : 'Training fortsetzen'}</a></section>
    <section><h2>Letzte Trainings</h2>
      ${earlier.length ? html`<${TrainingList} days=${earlier} /><a class="text more" href="#/trainings">Alle Trainings</a>`
        : html`<p class="muted">Hier erscheinen deine früheren Trainings.</p>`}</section>
  </main><${Nav} current="/" />`;
}

function Machines() {
  const [query, setQuery] = useState('');
  const today = t.isoDate();
  const q = t.nameKey(query);
  const all = Object.values(state.machines).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  const found = all.filter((m) => t.nameKey(`${m.name} ${m.note}`).includes(q));
  const isToday = (m) => t.doneSets(state.entries[t.entryId(m.id, today)]).length > 0;
  const row = (m) => html`<${MachineRow} key=${m.id} machine=${m} />`;
  const trained = found.filter(isToday);
  const rest = found.filter((m) => !isToday(m));
  const missing = q && !found.length;
  return html`<${Head} title="Geräte" /><main>
    <${Notices} />
    ${all.length > 0 && html`<input type="search" aria-label="Gerät suchen" placeholder="Gerät suchen" value=${query} onInput=${(e) => setQuery(e.target.value)} />`}
    ${!all.length && html`<div class="empty"><p>Leg dein erstes Gerät an. Am besten mit dem Namen, der im Studio draufsteht.</p></div>`}
    ${rest.length > 0 && html`${trained.length > 0 && html`<h2>Noch offen</h2>`}<ul class="list">${rest.map(row)}</ul>`}
    ${trained.length > 0 && html`<h2>Heute trainiert</h2><ul class="list trained">${trained.map(row)}</ul>`}
    ${missing && html`<p class="muted">Kein Gerät gefunden.</p>`}
  </main>
  <${Nav} current="/geraete"><a class="primary" href=${'#/neu' + (missing ? '/' + encodeURIComponent(query.trim()) : '')}>${missing ? `„${query.trim()}“ anlegen` : 'Neues Gerät'}</a><//>`;
}

const DayPicker = ({ label, value, onPick }) => html`<label class="inline">${label}
  <input type="date" value=${value} max=${t.isoDate()} onChange=${(e) => {
    const day = e.target.value;
    e.target.value = value ?? '';
    if (day && day <= t.isoDate() && day !== value) onPick(day);
  }} /></label>`;

function Trainings() {
  const days = t.trainings(state);
  return html`<${Head} title="Trainings" /><main>
    ${days.length ? html`<${TrainingList} days=${days} />`
      : html`<p class="muted">Sobald du einen Satz abhakst, erscheint hier dein Training.</p>`}
    <${DayPicker} label="Training nachtragen" onPick=${(day) => go(`/t/${day}`)} />
  </main><${Nav} current="/trainings" />`;
}

function Training({ date }) {
  const [message, setMessage] = useState('');
  const day = t.trainings(state).find((x) => x.date === date) ?? { ...t.emptyWorkout(date), ...state.workouts[date], entries: [] };
  const [sorting, setSorting] = useState(false);
  const shift = (index, step) => t.reorder(day.entries, index, step).forEach((e) => store.put('entries', e));
  const machineName = (e) => state.machines[e.machineId].name;
  const move = (to) => {
    const plan = t.planMove(state, date, to);
    if (!plan) return setMessage(`Am ${t.formatDate(to)} gibt es schon ein Training. Wähle einen anderen Tag.`);
    // Erst am neuen Tag anlegen, dann am alten entfernen
    plan.entries.forEach((e) => store.put('entries', e));
    if (plan.workout) store.put('workouts', plan.workout);
    plan.remove.forEach((id) => store.remove('entries', id));
    if (plan.workout) store.remove('workouts', date);
    location.replace(`#/t/${to}`);
  };
  const del = () => {
    if (!confirm(`Training vom ${t.formatDate(date)} mit allen Sätzen löschen? Das kannst du nicht rückgängig machen.`)) return;
    Object.values(state.entries).filter((e) => e.date === date).forEach((e) => store.remove('entries', e.id));
    if (state.workouts[date]) store.remove('workouts', date);
    go('/trainings');
  };
  const exists = day.entries.length > 0 || day.name || day.place;
  const usual = t.machinesLastTime(state, day.name, date).filter((m) => !day.entries.some((e) => e.machineId === m.id));
  const others = Object.values(state.machines).filter((m) => !day.entries.some((e) => e.machineId === m.id)).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  return html`<${Head} title=${day.name || 'Training'} back="/trainings" /><main>
    <div><p class="muted">${t.formatDay(date)}</p>${t.timeSpan(day) && html`<p class="big">${t.timeSpan(day)}</p>`}</div>
    <section><h2>Name</h2><${NameField} date=${date} /></section>
    <section><h2>Ort</h2><${PlaceField} date=${date} /></section>
    ${day.entries.length > 0 && html`<section><div class="section-head"><h2>Eingetragen</h2>
      ${day.entries.length > 1 && html`<button class="link" aria-pressed=${sorting} onClick=${() => setSorting(!sorting)}>${sorting ? 'Fertig' : 'Reihenfolge ändern'}</button>`}</div>
      <ol class="list trained numbered">${day.entries.map((e, i) => html`<li key=${e.id}>${sorting
        ? html`<div class="sort-row"><strong>${machineName(e)}</strong>
          <button aria-label=${`${machineName(e)} nach oben`} disabled=${i === 0} onClick=${() => shift(i, -1)}><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></svg></button>
          <button aria-label=${`${machineName(e)} nach unten`} disabled=${i === day.entries.length - 1} onClick=${() => shift(i, 1)}><svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6" /></svg></button></div>`
        : html`<a href=${`#/g/${e.machineId}/${date}`}><strong>${machineName(e)}</strong><span class="muted">${t.describe(t.doneSets(e))}</span></a>`}</li>`)}</ol></section>`}
    ${date === t.isoDate() && usual.length > 0 && html`<section><h2>Beim letzten Mal „${day.name}“</h2>
      <ul class="list">${usual.map((m) => html`<${MachineRow} key=${m.id} machine=${m} />`)}</ul></section>`}
    <section><h2>Gerät eintragen</h2><div class="choice">
      <select aria-label="Gerät eintragen" disabled=${!others.length} onChange=${(e) => e.target.value && go(`/g/${e.target.value}/${date}`)}>
        <option value="">Gerät auswählen</option>${others.map((m) => html`<option key=${m.id} value=${m.id}>${m.name}</option>`)}</select>
      <a class="secondary" href=${`#/neu//${date}`}>Neues Gerät</a></div></section>
    ${date === t.isoDate() && day.entries.length > 0 && (day.finished
      ? html`<div class="finished" role="status"><strong>Training beendet</strong><button class="link" onClick=${() => updateWorkout(date, { finished: false })}>Doch weitermachen</button></div>`
      : html`<button class="primary" onClick=${() => { updateWorkout(date, { end: t.clock(), finished: true }); scrollTo(0, 0); }}>Training beenden</button>`)}
    <div class="pair"><label>Beginn<input type="time" value=${day.start} onChange=${(e) => updateWorkout(date, { start: e.target.value })} /></label>
      <label>Ende<input type="time" value=${day.end} onChange=${(e) => updateWorkout(date, { end: e.target.value, ...(!e.target.value && { finished: false }) })} /></label></div>
    ${exists && html`<section><${DayPicker} label="Datum ändern" value=${date} onPick=${move} />
      <p class="hint" role="alert">${message}</p>
      <button class="link danger" onClick=${del}>Training löschen</button></section>`}
  </main>`;
}

// Text bleibt beim Tippen unangetastet, übernommen wird beim Verlassen des Felds.
function NumField({ value, onCommit, integer, label }) {
  const [draft, setDraft] = useState(null);
  const commit = () => {
    if (draft == null) return;
    const n = t.parseNum(draft, { integer });
    if (n != null || !draft.trim()) onCommit(n);
    setDraft(null);
  };
  return html`<input class="num" inputmode=${integer ? 'numeric' : 'decimal'} autocomplete="off" aria-label=${label}
    value=${draft ?? t.num(value)} onFocus=${(e) => { setDraft(e.target.value); const el = e.target; setTimeout(() => el.select?.()); }}
    onInput=${(e) => setDraft(e.target.value)} onBlur=${commit}
    onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} />`;
}

const Stepper = ({ value, step, integer, label, onCommit }) => html`<div class="stepper" role="group" aria-label=${label}>
  <button aria-label=${`${label} verringern`} onClick=${() => onCommit(Math.max(0, t.round((value ?? 0) - step)))}>−</button>
  <${NumField} value=${value} integer=${integer} label=${label} onCommit=${onCommit} />
  <button aria-label=${`${label} erhöhen`} onClick=${() => onCommit(t.round((value ?? 0) + step))}>+</button>
</div>`;

function Machine({ machine: m, date, today }) {
  const [hint, setHint] = useState('');
  const id = t.entryId(m.id, date);
  const last = t.lastBefore(state.entries, m.id, date);
  const lastFail = t.lastFailBefore(state.entries, m.id, date);
  const current = () => state.entries[id]?.sets ?? t.startSets(m, last, lastFail);
  const sets = current();
  const target = t.goal(m, last);
  const save = (next) => {
    setHint('');
    if (date === today && !state.workouts[date]?.start) {
      updateWorkout(date, { start: t.clock() });
    }
    // Der erste abgehakte Satz bestimmt den Platz in der Reihenfolge des Trainings
    const order = state.entries[id]?.order ?? (next.some((s) => s.done) ? Date.now() : null);
    store.put('entries', { id, machineId: m.id, date, sets: next, ...(order != null && { order }) });
  };
  const change = (i, field, value) => {
    const now = current();
    const old = now[i][field];
    save(now.map((s, j) => {
      if (j === i) return { ...s, [field]: value, done: s.done && value != null };
      // Folgesätze mit demselben Gewicht ziehen mit, solange sie offen sind
      const follows = j > i && !s.done && !s.fail === !now[i].fail && s[field] === old && (field === 'w' || old == null);
      return follows ? { ...s, [field]: value } : s;
    }));
  };
  const toggle = (i) => {
    const s = current()[i];
    if (!s.done && s.fail && s.w == null) return setHint('Trag zuerst das Gewicht ein.');
    if (!s.done && !s.fail && (s.w == null || !s.r)) return setHint('Trag zuerst Gewicht und Wiederholungen ein. Ohne Zusatzgewicht nimm 0 kg.');
    save(current().map((x, j) => (j === i ? { ...x, done: !x.done } : x)));
    // Der zuletzt abgehakte Satz des Tages bestimmt das Ende, bis das Training ausdrücklich beendet ist
    if (!s.done && date === today && !state.workouts[date]?.finished) updateWorkout(date, { end: t.clock() });
  };
  const applyGoal = () => {
    const normal = current().filter((s) => !s.fail);
    const next = normal.map((s, i) => (s.done || !target.sets[i] ? s : target.sets[i]));
    save([...next, ...target.sets.slice(normal.length), ...current().filter((s) => s.fail)]);
  };
  // Sätze bis Versagen stehen immer am Ende
  const addSet = () => {
    const normal = current().filter((s) => !s.fail);
    save([...normal, normal.length ? { ...normal.at(-1), done: false } : { w: null, r: null, done: false }, ...current().filter((s) => s.fail)]);
  };
  const removeOpen = () => {
    const index = current().findLastIndex((s) => !s.done);
    if (index >= 0) save(current().filter((_, i) => i !== index));
  };
  const addFail = () => {
    const now = current();
    const kept = now.every((s) => !s.done && s.w == null) ? [] : now;
    save([...kept, t.failSet(kept.findLast((s) => s.fail)?.w ?? t.failSets(lastFail)[0]?.w ?? null)]);
  };
  const history = t.historyOf(state.entries, m.id).filter((e) => e.date !== date);
  const allDone = sets.length > 0 && sets.every((s) => s.done);

  return html`<${Head} title=${m.name} back=${origin}><a class="text" href=${`#/g/${m.id}/bearbeiten`}>Bearbeiten</a><//>
  <main>
    ${date !== today && html`<p class="notice">Eintrag vom ${t.formatDate(date)}. <a href=${`#/g/${m.id}`}>Zu heute</a></p>`}
    ${m.note && html`<p class="note">${m.note}</p>`}
    ${last ? html`<section class="compare">
      <div><h2>Letztes Mal</h2><p class="big">${t.describe(t.workSets(last))}</p><p class="muted">${t.daysAgo(last.date, today)}</p></div>
      <div><h2>Ziel</h2><p class="big">${t.describe(target.sets)}</p>
        <p class="muted">${target.kind === 'weight' ? 'Alle Sätze geschafft, also mehr Gewicht.' : `Bis ${m.repMax} Wiederholungen steigern, dann mehr Gewicht.`}</p>
        <button class="secondary" onClick=${applyGoal} disabled=${allDone}>Ziel eintragen</button></div>
    </section>` : lastFail ? html`<p class="muted">Letztes Mal ${t.describe(t.failSets(lastFail))}, ${t.daysAgo(lastFail.date, today)}</p>`
      : html`<p class="muted">Erstes Mal an diesem Gerät. Trag ein, womit du startest.</p>`}
    <section>
      <div class="set labels" aria-hidden="true"><span>Gewicht in kg</span><span>Wiederholungen</span><span>Satz</span></div>
      ${sets.map((s, i) => html`<div class=${'set' + (s.done ? ' done' : '')} key=${i}>
        <${Stepper} value=${s.w} step=${m.step} label=${`Satz ${i + 1}, Gewicht`} onCommit=${(v) => change(i, 'w', v)} />
        ${s.fail ? html`<span class="fail">bis Versagen</span>`
          : html`<${Stepper} value=${s.r} step=${1} integer label=${`Satz ${i + 1}, Wiederholungen`} onCommit=${(v) => change(i, 'r', v)} />`}
        <button class="check" aria-pressed=${s.done} aria-label=${`Satz ${i + 1} geschafft`} onClick=${() => toggle(i)}>
          ${s.done ? html`<svg viewBox="0 0 24 24"><path d="M5 12.5l5 5L19 7" /></svg>` : i + 1}</button>
      </div>`)}
      <p class="hint" role="status">${hint}</p>
      <div class="row">
        <button class="secondary" onClick=${addSet}>Satz dazu</button>
        <button class="secondary" disabled=${sets.length < 2 || allDone} onClick=${removeOpen}>Offenen Satz weg</button>
        <button class="secondary wide" onClick=${addFail}>Satz bis Versagen</button>
      </div>
    </section>
    <section>
      <h2>Verlauf</h2>
      ${history.length ? html`<ul class="list">${history.map((e) => html`<li key=${e.id}><a href=${`#/g/${m.id}/${e.date}`}>
        <strong>${t.describe(t.doneSets(e))}</strong><span class="muted">${[t.formatDate(e.date), state.workouts[e.date]?.name, state.workouts[e.date]?.place].filter(Boolean).join(', ')}</span></a></li>`)}</ul>`
        : html`<p class="muted">Hier erscheinen deine früheren Trainings.</p>`}
      <${DayPicker} label="Anderen Tag nachtragen" onPick=${(day) => go(`/g/${m.id}/${day}`)} />
      ${state.entries[id] && html`<button class="link danger" onClick=${() => {
        if (confirm(`Eintrag vom ${t.formatDate(date)} löschen?`)) store.remove('entries', id);
      }}>Eintrag vom ${t.formatDate(date)} löschen</button>`}
    </section>
  </main>${date === today && html`<${PlacePrompt} date=${date} />`}`;
}

function MachineForm({ machine, name, date }) {
  const [error, setError] = useState('');
  const m = machine ?? { name, note: '', sets: 3, repMin: 8, repMax: 12, step: 2.5 };
  const submit = (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const title = f.title.value.trim().replace(/\s+/g, ' ');
    const twin = Object.values(state.machines).find((x) => x.id !== machine?.id && t.nameKey(x.name) === t.nameKey(title));
    const [sets, repMin, repMax] = ['sets', 'repMin', 'repMax'].map((k) => t.parseNum(f[k].value, { integer: true }));
    const step = t.parseNum(f.step.value);
    if (!title) return setError('Gib dem Gerät einen Namen.');
    if (twin) return setError(`„${twin.name}“ gibt es schon. Nimm einen anderen Namen, zum Beispiel mit der Gerätenummer.`);
    if (!sets || sets > 20) return setError('Trag 1 bis 20 Sätze ein.');
    if (!repMin || !repMax || repMin > repMax) return setError('Die Wiederholungen müssen von klein nach groß gehen, zum Beispiel 8 bis 12.');
    if (!step) return setError('Der Gewichtsschritt muss größer als 0 sein.');
    const id = machine?.id ?? store.newId();
    store.put('machines', { id, name: title, note: f.note.value.trim(), sets, repMin, repMax, step });
    go(`/g/${id}${date ? `/${date}` : ''}`);
  };
  const del = () => {
    const entries = Object.values(state.entries).filter((e) => e.machineId === machine.id);
    if (!confirm(`„${machine.name}“ mit dem gesamten Verlauf löschen? Das kannst du nicht rückgängig machen.`)) return;
    go('/geraete');
    entries.forEach((e) => store.remove('entries', e.id));
    store.remove('machines', machine.id);
  };
  return html`<${Head} title=${machine ? 'Gerät bearbeiten' : 'Neues Gerät'} back=${machine ? `/g/${machine.id}` : origin} />
  <main><form onSubmit=${submit}>
    <label>Name<input name="title" defaultValue=${m.name} maxlength="60" autocomplete="off" placeholder="z. B. Beinpresse 14" /></label>
    <label>Notiz<input name="note" defaultValue=${m.note} maxlength="200" autocomplete="off" placeholder="z. B. Sitz auf Stufe 4" /></label>
    <div class="pair">
      <label>Sätze<input name="sets" inputmode="numeric" defaultValue=${m.sets} /></label>
      <label>Gewichtsschritt in kg<input name="step" inputmode="decimal" defaultValue=${t.num(m.step)} /></label>
      <label>Wiederholungen von<input name="repMin" inputmode="numeric" defaultValue=${m.repMin} /></label>
      <label>bis<input name="repMax" inputmode="numeric" defaultValue=${m.repMax} /></label>
    </div>
    <p class="hint" role="alert">${error}</p>
    <button class="primary">Speichern</button>
    ${machine && html`<button type="button" class="link danger" onClick=${del}>Gerät löschen</button>`}
  </form></main>`;
}

function More() {
  const [message, setMessage] = useState('');
  const download = () => {
    const data = { app: 'trainingslog', version: 1, machines: Object.values(state.machines), entries: Object.values(state.entries), workouts: Object.values(state.workouts) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `trainingslog-${t.isoDate()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const upload = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const plan = applyImport(JSON.parse(await file.text()));
      setMessage(`Übernommen. Neue Geräte: ${plan.machines.length}, neue oder ergänzte Einträge: ${plan.entries.length}, ergänzte Trainings: ${plan.workouts.length}.`);
    } catch (err) {
      setMessage(err instanceof SyntaxError ? 'Die Datei ist nicht lesbar.' : err.message);
    }
  };
  const logout = () => {
    if (!state.pending || confirm('Einige Einträge sind noch nicht abgeglichen. Trotzdem abmelden?')) store.logout();
  };
  return html`<${Head} title="Mehr" /><main>
    <section><h2>Sicherung</h2>
      <p>Lade ab und zu eine Kopie deiner Daten herunter. Beim Einlesen wird nur ergänzt, was fehlt.</p>
      <div class="row"><button class="secondary" onClick=${download}>Herunterladen</button>
      <label class="secondary file">Einlesen<input type="file" accept="application/json,.json" onChange=${upload} /></label></div>
      <p role="status">${message}</p></section>
    ${!state.local && html`<section><h2>Konto</h2><p>${state.user.email}</p><button class="secondary" onClick=${logout}>Abmelden</button></section>`}
  </main><${Nav} current="/mehr" />`;
}

render(html`<${App} />`, document.getElementById('app'));
store.init();
if ('serviceWorker' in navigator && !EMULATOR) {
  const hadVersion = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => hadVersion && store.setUpdate());
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}));
  });
}
