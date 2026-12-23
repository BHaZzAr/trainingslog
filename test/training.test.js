import test from 'node:test';
import assert from 'node:assert/strict';
import * as t from '../src/training.js';

const m = { id: 'a', name: 'Beinpresse', note: '', sets: 3, repMin: 8, repMax: 12, step: 2.5 };
const e = (date, ...sets) => ({ id: `a_${date}`, machineId: 'a', date, sets: sets.map(([w, r, done = true]) => ({ w, r, done })) });
const wr = (g) => g.sets.map((s) => [s.w, s.r]);

test('mehr Wiederholungen, solange nicht alle Sätze oben sind', () => {
  const g = t.goal(m, e('2026-01-01', [50, 12], [50, 11], [50, 10]));
  assert.equal(g.kind, 'reps');
  assert.deepEqual(wr(g), [[50, 12], [50, 12], [50, 11]]);
});
test('mehr Gewicht, wenn alle Sätze oben sind, auch bei wechselnden Gewichten', () => {
  const g = t.goal(m, e('2026-01-01', [50, 12], [55, 12], [60, 13]));
  assert.equal(g.kind, 'weight');
  assert.deepEqual(wr(g), [[52.5, 8], [57.5, 8], [62.5, 8]]);
});
test('zu wenige Sätze ergeben kein höheres Gewicht', () => {
  assert.deepEqual(wr(t.goal(m, e('2026-01-01', [50, 12], [50, 12], [50, 12, false]))), [[50, 12], [50, 12], [50, 12]]);
});
test('ohne frühere Sätze kein Ziel, aber leere Vorbelegung', () => {
  assert.equal(t.goal(m, null), null);
  assert.equal(t.startSets(m, null).length, 3);
});
test('letztes Training ignoriert nicht abgehakte Tage und den Tag selbst', () => {
  const entries = Object.fromEntries([e('2026-01-01', [50, 8]), e('2026-01-03', [55, 8, false]), e('2026-01-05', [60, 8])].map((x) => [x.id, x]));
  assert.equal(t.lastBefore(entries, 'a', '2026-01-05').date, '2026-01-01');
});
test('Zahlen mit Komma', () => {
  assert.equal(t.parseNum('52,5'), 52.5);
  assert.equal(t.parseNum('0'), 0);
  for (const bad of ['', 'abc', '-5', '1,2,3']) assert.equal(t.parseNum(bad), null);
  assert.equal(t.num(52.5), '52,5');
});
test('Namen gelten unabhängig von Groß- und Leerschreibung als gleich', () => {
  assert.equal(t.nameKey('  Beinpresse   2 '), t.nameKey('beinpresse 2'));
});
test('Import ergänzt Fehlendes und führt gleichnamige Geräte zusammen', () => {
  const state = { machines: { x: { ...m, id: 'x' } }, entries: { 'x_2026-01-01': { ...e('2026-01-01', [99, 9]), machineId: 'x' } } };
  const p = t.planImport({ app: 'trainingslog', machines: [m], entries: [e('2026-01-01', [1, 1]), e('2026-01-02', [2, 2])] }, state);
  assert.equal(p.machines.length, 0);
  assert.deepEqual(p.entries.map((x) => x.id), ['x_2026-01-02']);
  assert.throws(() => t.planImport({ foo: 1 }, state));
});

test('Trainings fassen Geräte pro Tag zusammen und lassen sich verschieben', () => {
  const x = { ...e('2026-01-01', [50, 8]) };
  const y = { ...e('2026-01-03', [55, 8]) };
  const state = { machines: { a: m }, entries: { [x.id]: x, [y.id]: y }, workouts: { '2026-01-01': { id: '2026-01-01', date: '2026-01-01', name: 'Beine' } } };
  assert.deepEqual(t.trainings(state).map((d) => [d.date, d.name, d.entries.length]), [['2026-01-03', '', 1], ['2026-01-01', 'Beine', 1]]);
  assert.equal(t.planMove(state, '2026-01-01', '2026-01-03'), null);
  const p = t.planMove(state, '2026-01-01', '2026-01-02');
  assert.deepEqual([p.remove, p.entries[0].id, p.workout.id], [['a_2026-01-01'], 'a_2026-01-02', '2026-01-02']);
});

test('Orte nach Häufigkeit, Import ergänzt Ort und Beginn ohne Vorhandenes zu ändern', () => {
  const w = (date, place, name = '') => ({ id: date, date, name, place, start: '' });
  const list = [w('2026-01-01', 'A'), w('2026-01-02', 'B'), w('2026-01-03', 'B'), w('2026-01-04', 'C'), w('2026-01-05', '')];
  assert.deepEqual(t.byUse(Object.fromEntries(list.map((x) => [x.id, x])), 'place'), ['B', 'C', 'A']);
  const state = { machines: {}, entries: {}, workouts: { '2026-01-01': { id: '2026-01-01', date: '2026-01-01', name: 'Push' } } };
  const p = t.planImport({ app: 'trainingslog', machines: [], entries: [], workouts: [{ date: '2026-01-01', name: 'Pull', place: 'A', start: '11:00', end: 'x' }] }, state);
  assert.deepEqual(p.workouts, [{ id: '2026-01-01', date: '2026-01-01', name: 'Push', place: 'A', start: '11:00', end: '', finished: false }]);
});

test('Sätze bis Versagen werden dokumentiert, zählen aber nicht für das Ziel', () => {
  const f = { w: 20, r: null, done: true, fail: true };
  const mixed = e('2026-01-02', [50, 12], [50, 12], [50, 12]);
  mixed.sets.push(f);
  assert.deepEqual(wr(t.goal(m, mixed)), [[52.5, 8], [52.5, 8], [52.5, 8]]);
  assert.equal(t.startSets(m, mixed).length, 3);
  assert.equal(t.describe(mixed.sets).replaceAll('\u00a0', ' '), '3 × 12 mit 50 kg, 20 kg bis Versagen');
  const only = { ...e('2026-01-03'), sets: [f] };
  const entries = { [mixed.id]: mixed, [only.id]: only };
  assert.equal(t.lastBefore(entries, 'a', '2026-01-09').date, '2026-01-02');
  assert.equal(t.trainings({ machines: { a: m }, entries, workouts: {} }).length, 2);
  assert.deepEqual(t.startSets(m, null, only), [{ ...f, done: false }]);
  const p = t.planImport({ app: 'trainingslog', machines: [m], entries: [only] }, { machines: {}, entries: {}, workouts: {} });
  assert.deepEqual(p.entries[0].sets, [f]);
});

test('Namen nach Häufigkeit vor den Vorgaben, Geräte vom letzten gleichnamigen Training', () => {
  const w = (date, name) => ({ id: date, date, name, place: '', start: '' });
  const workouts = Object.fromEntries([w('2026-01-01', 'Pull'), w('2026-01-02', 'Arme'), w('2026-01-03', 'Pull')].map((x) => [x.id, x]));
  assert.deepEqual(t.nameOptions(workouts), ['Pull', 'Arme', 'Beine', 'Oberkörper', 'Push', 'Ganzkörper']);
  const x = e('2026-01-03', [50, 8]);
  const state = { machines: { a: m }, entries: { [x.id]: x }, workouts };
  assert.deepEqual(t.machinesLastTime(state, 'pull', '2026-01-09').map((y) => y.id), ['a']);
  assert.deepEqual(t.machinesLastTime(state, 'Arme', '2026-01-09'), []);
});

test('Reihenfolge im Training bleibt erhalten und wird beim Import ergänzt', () => {
  const x = { ...e('2026-01-01', [50, 8]), order: 2 };
  const y = { ...e('2026-01-01', [20, 8]), id: 'b_2026-01-01', machineId: 'b', order: 1 };
  const machines = { a: m, b: { ...m, id: 'b', name: 'Zug' } };
  const state = { machines, entries: { [x.id]: x, [y.id]: y }, workouts: {} };
  assert.deepEqual(t.trainings(state)[0].entries.map((z) => z.machineId), ['b', 'a']);
  const { order, ...plain } = x;
  const changed = { ...plain, sets: [{ w: 55, r: 8, done: true }] };
  const p = t.planImport({ app: 'trainingslog', machines: [m], entries: [x] }, { machines, entries: { [x.id]: changed }, workouts: {} });
  assert.deepEqual(p.entries, [{ ...changed, order: 2 }]);
  assert.equal(t.planImport({ app: 'trainingslog', machines: [m], entries: [x] }, { ...state, entries: { [x.id]: { ...x, order: 9 } } }).entries.length, 0);
});

test('Übungen verschieben, auch bei Einträgen ohne Reihenfolge', () => {
  const list = [{ id: 'x' }, { id: 'y', order: 2 }, { id: 'z', order: 1700000000000 }];
  assert.deepEqual(t.reorder(list, 2, -1), [{ id: 'x', order: 1 }, { id: 'z', order: 2 }, { id: 'y', order: 3 }]);
  assert.deepEqual(t.reorder([{ id: 'x', order: 1 }, { id: 'y', order: 2 }, { id: 'z', order: 3 }], 0, 1), [{ id: 'y', order: 1 }, { id: 'x', order: 2 }]);
});

test('Zeitraum und Dauer', () => {
  assert.equal(t.timeSpan({ start: '11:00', end: '12:25' }), '11:00 bis 12:25 Uhr, 1 Std. 25 Min.');
  assert.equal(t.duration('11:00', '13:00'), '2 Std.');
  assert.equal(t.duration('11:00', '11:45'), '45 Min.');
  assert.equal(t.duration('11:00', '11:00'), '0 Min.');
  assert.equal(t.duration('23:30', '00:40'), '1 Std. 10 Min.');
  assert.equal(t.timeSpan({ start: '11:00', end: '' }), 'Beginn 11:00 Uhr');
  assert.equal(t.timeSpan({ start: '', end: '' }), '');
});

test('Import übernimmt ein beendetes Training samt Uhrzeit', () => {
  const w = { id: '2026-01-01', date: '2026-01-01', name: 'Push', place: 'A', start: '11:00', end: '12:00', finished: true };
  const plan = (workouts) => t.planImport({ app: 'trainingslog', machines: [], entries: [], workouts: [w] }, { machines: {}, entries: {}, workouts }).workouts;
  assert.deepEqual(plan({}), [w]);
  assert.equal(plan({ [w.id]: { ...w, name: '', end: '12:30', finished: false } })[0].finished, false);
});
