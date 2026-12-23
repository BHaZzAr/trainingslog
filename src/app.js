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
  return html`${error}<${Page} />`;
}

function Page() {
  if (state.phase === 'loading') return html`<main class="center"><p class="muted">Lädt …</p></main>`;
  if (state.phase === 'failed') return html`<main class="center"><p>Die App konnte nicht starten. Lade die Seite neu.</p></main>`;
  if (state.phase === 'login') return html`<${Login} />`;
  const [page, id, sub] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (page === 'neu') return html`<${MachineForm} key="neu" name=${id ?? ''} />`;
  if (page === 'trainings') return html`<${Trainings} />`;
  if (page === 't' && /^\d{4}-\d\d-\d\d$/.test(id ?? '') && id <= t.isoDate()) return html`<${Training} key=${id} date=${id} />`;
  if (page === 'mehr') return html`<${More} />`;
  if (page === 'g') {
    const machine = state.machines[id];
    if (!machine) return html`<${Head} title="Gerät nicht gefunden" back="/" /><main />`;
    if (sub === 'bearbeiten') return html`<${MachineForm} key=${id} machine=${machine} />`;
    const today = t.isoDate();
    const date = /^\d{4}-\d\d-\d\d$/.test(sub ?? '') && sub <= today ? sub : today;
    return html`<${Machine} key=${id + date} machine=${machine} date=${date} today=${today} />`;
  }
  return html`<${Home} />`;
}

const Head = ({ title, back, children }) => html`<header>
  ${back != null && html`<a class="icon" href=${'#' + back} aria-label="Zurück"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></a>`}
  <h1>${title}</h1>${children}
</header>`;

const Nav = ({ current, children }) => html`<footer>${children}<nav aria-label="Bereiche">
  ${[['/', 'Geräte'], ['/trainings', 'Trainings'], ['/mehr', 'Mehr']].map(([path, label]) =>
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
    <h1>Trainingslog</h1>
    <label>E-Mail<input name="email" type="email" autocomplete="username" required /></label>
    <label>Passwort<input name="password" type="password" autocomplete="current-password" required /></label>
    <p role="status">${message}</p>
    <button class="primary" disabled=${busy}>Anmelden</button>
    <button type="button" class="link" disabled=${busy} onClick=${forgot}>Passwort vergessen</button>
  </form></main>`;
}

function updateWorkout(date, patch) {
  const next = { ...t.emptyWorkout(date), ...state.workouts[date], ...patch };
  if (next.name || next.place || next.start) store.put('workouts', next);
  else if (state.workouts[date]) store.remove('workouts', date);
}

function PlaceField({ date }) {
  const places = t.placesByUse(state.workouts);
  const [adding, setAdding] = useState(false);
  const place = state.workouts[date]?.place ?? '';
  const submit = (e) => {
    e.preventDefault();
    const name = e.target.elements.place.value.trim().replace(/\s+/g, ' ');
    if (!name) return;
    updateWorkout(date, { place: places.find((p) => t.nameKey(p) === t.nameKey(name)) ?? name });
    setAdding(false);
  };
  if (adding || !places.length) return html`<form class="place" onSubmit=${submit}>
    <input name="place" aria-label="Neuer Ort" placeholder="Neuer Ort" maxlength="60" autocomplete="off" />
    <button class="secondary">Speichern</button></form>`;
  return html`<div class="place"><select aria-label="Ort" value=${place} onChange=${(e) => updateWorkout(date, { place: e.target.value })}>
    <option value="">Ort auswählen</option>${places.map((p) => html`<option key=${p} value=${p}>${p}</option>`)}</select>
    <button class="secondary" onClick=${() => setAdding(true)}>Neuer Ort</button></div>`;
}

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

function Home() {
  const [query, setQuery] = useState('');
  const today = t.isoDate();
  const q = t.nameKey(query);
  const all = Object.values(state.machines).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  const found = all.filter((m) => t.nameKey(`${m.name} ${m.note}`).includes(q));
  const isToday = (m) => t.doneSets(state.entries[t.entryId(m.id, today)]).length > 0;
  const row = (m) => {
    const last = t.historyOf(state.entries, m.id)[0];
    return html`<li key=${m.id}><a href=${`#/g/${m.id}`}>
      <strong>${m.name}</strong>
      <span class="muted">${last ? `${t.describe(t.doneSets(last))}, ${t.daysAgo(last.date, today)}` : 'Noch nicht trainiert'}</span>
    </a></li>`;
  };
  const trained = found.filter(isToday);
  const rest = found.filter((m) => !isToday(m));
  const now = t.trainings(state).find((x) => x.date === today);
  const exact = all.some((m) => t.nameKey(m.name) === q);
  return html`<${Head} title="Trainingslog" />
  <main>
    ${state.local && html`<p class="notice">Testbetrieb: Deine Daten liegen nur in diesem Browser.</p>`}
    <${TestData} />
    ${state.pending && html`<p class="notice" role="status">Gespeichert auf diesem Gerät. Wird abgeglichen, sobald du Empfang hast.</p>`}
    ${all.length > 0 && html`<ul class="list"><li><a href=${`#/t/${today}`}><strong>${now?.name || 'Training heute'}</strong>
      <span class="muted">${now?.entries.length ? `${now.start ? `Heute ab ${now.start} Uhr` : 'Heute'}, ${t.summary(now.entries.length)}` : 'Heute noch kein Satz abgehakt'}${now?.name ? '' : '. Namen geben'}</span></a></li></ul>`}
    ${all.length > 0 && html`<input type="search" aria-label="Gerät suchen" placeholder="Gerät suchen" value=${query} onInput=${(e) => setQuery(e.target.value)} />`}
    ${!all.length && html`<div class="empty"><p>Leg dein erstes Gerät an. Am besten mit dem Namen, der im Studio draufsteht.</p></div>`}
    ${rest.length > 0 && html`${trained.length > 0 && html`<h2>Noch offen</h2>`}<ul class="list">${rest.map(row)}</ul>`}
    ${trained.length > 0 && html`<h2>Heute trainiert</h2><ul class="list trained">${trained.map(row)}</ul>`}
    ${all.length > 0 && !found.length && html`<p class="muted">Kein Gerät gefunden.</p>`}
  </main>
  <${Nav} current="/"><a class="primary" href=${'#/neu' + (q && !exact && !found.length ? '/' + encodeURIComponent(query.trim()) : '')}>${q && !found.length ? `„${query.trim()}“ anlegen` : 'Neues Gerät'}</a><//>`;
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
    ${days.length ? html`<ul class="list">${days.map((d) => html`<li key=${d.date}><a href=${`#/t/${d.date}`}>
      <strong>${d.name || 'Training ohne Namen'}</strong>
      <span class="muted">${[t.formatDay(d.date), d.start && `${d.start} Uhr`, d.place, t.summary(d.entries.length)].filter(Boolean).join(', ')}</span></a></li>`)}</ul>`
      : html`<p class="muted">Sobald du einen Satz abhakst, erscheint hier dein Training.</p>`}
    <${DayPicker} label="Training nachtragen" onPick=${(day) => go(`/t/${day}`)} />
  </main><${Nav} current="/trainings" />`;
}

function Training({ date }) {
  const [message, setMessage] = useState('');
  const day = t.trainings(state).find((x) => x.date === date) ?? { ...t.emptyWorkout(date), ...state.workouts[date], entries: [] };
  const machineName = (e) => state.machines[e.machineId].name;
  const byName = (a, b) => a.localeCompare(b, 'de', { numeric: true });
  const setName = (name) => updateWorkout(date, { name });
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
  const others = Object.values(state.machines).filter((m) => !day.entries.some((e) => e.machineId === m.id)).sort((a, b) => byName(a.name, b.name));
  return html`<${Head} title=${day.name || 'Training'} back="/trainings" /><main>
    <p class="muted">${t.formatDay(date)}</p>
    <section><h2>Name</h2>
      <div class="chips">${t.nameSuggestions(state.workouts).map((n) => html`<button key=${n} class="chip" aria-pressed=${day.name === n}
        onClick=${() => setName(day.name === n ? '' : n)}>${n}</button>`)}</div>
      <input aria-label="Eigener Name" placeholder="Eigener Name" maxlength="40" autocomplete="off" value=${day.name}
        onChange=${(e) => setName(e.target.value.trim())} onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} /></section>
    <section><h2>Ort</h2><${PlaceField} date=${date} /></section>
    <label>Beginn<input type="time" value=${day.start} onChange=${(e) => updateWorkout(date, { start: e.target.value })} /></label>
    <section><h2>Geräte</h2>
      ${day.entries.length > 0 && html`<ul class="list">${day.entries.sort((a, b) => byName(machineName(a), machineName(b))).map((e) => html`<li key=${e.id}>
        <a href=${`#/g/${e.machineId}/${date}`}><strong>${machineName(e)}</strong><span class="muted">${t.describe(t.doneSets(e))}</span></a></li>`)}</ul>`}
      ${others.length > 0 && html`<label class="inline">Gerät eintragen<select onChange=${(e) => e.target.value && go(`/g/${e.target.value}/${date}`)}>
        <option value="">Auswählen</option>${others.map((m) => html`<option key=${m.id} value=${m.id}>${m.name}</option>`)}</select></label>`}
    </section>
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
      const now = new Date();
      updateWorkout(date, { start: `${t.pad(now.getHours())}:${t.pad(now.getMinutes())}` });
    }
    store.put('entries', { id, machineId: m.id, date, sets: next });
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

  return html`<${Head} title=${m.name} back=${date === today ? '/' : `/t/${date}`}><a class="text" href=${`#/g/${m.id}/bearbeiten`}>Bearbeiten</a><//>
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

function MachineForm({ machine, name }) {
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
    go(`/g/${id}`);
  };
  const del = () => {
    const entries = Object.values(state.entries).filter((e) => e.machineId === machine.id);
    if (!confirm(`„${machine.name}“ mit dem gesamten Verlauf löschen? Das kannst du nicht rückgängig machen.`)) return;
    go('/');
    entries.forEach((e) => store.remove('entries', e.id));
    store.remove('machines', machine.id);
  };
  return html`<${Head} title=${machine ? 'Gerät bearbeiten' : 'Neues Gerät'} back=${machine ? `/g/${machine.id}` : '/'} />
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
      setMessage(`Übernommen. Neue Geräte: ${plan.machines.length}, neue Einträge: ${plan.entries.length}, ergänzte Trainings: ${plan.workouts.length}.`);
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
if ('serviceWorker' in navigator && !EMULATOR) navigator.serviceWorker.register('./sw.js');
