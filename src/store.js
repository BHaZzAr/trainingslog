import { firebaseConfig } from './config.js';

// Zustand für die Oberfläche. Jede Änderung wird sofort hier sichtbar und danach gespeichert.
export const state = { phase: 'loading', local: false, user: null, machines: {}, entries: {}, workouts: {}, pending: false, error: null };
const listeners = new Set();
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => listeners.forEach((fn) => fn());
export const setError = (text) => { state.error = text; emit(); };
export const setUpdate = () => { state.update = true; emit(); };

let backend;

export const newId = () => crypto.randomUUID();
export function put(kind, item) {
  state[kind] = { ...state[kind], [item.id]: item };
  backend.put(kind, item);
  emit();
}
export function remove(kind, id) {
  const { [id]: _, ...rest } = state[kind];
  state[kind] = rest;
  backend.remove(kind, id);
  emit();
}
export const login = (email, password) => backend.login(email, password);
export const resetPassword = (email) => backend.resetPassword(email);
export const logout = () => backend.logout();

const KEY = 'trainingslog';
const KINDS = ['machines', 'entries', 'workouts'];

// Daten aus der Zeit vor der Firebase-Anbindung, die noch in diesem Browser liegen
export function testData() {
  try {
    const { machines, entries, workouts = {} } = JSON.parse(localStorage.getItem(KEY));
    const data = { app: 'trainingslog', machines: Object.values(machines), entries: Object.values(entries), workouts: Object.values(workouts) };
    return data.machines.length ? data : null;
  } catch { return null; }
}
export function clearTestData() { localStorage.removeItem(KEY); emit(); }

function localBackend() {
  const read = () => {
    try { Object.assign(state, JSON.parse(localStorage.getItem(KEY)) ?? {}); }
    catch { state.error = 'Die lokalen Daten konnten nicht gelesen werden.'; }
  };
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ machines: state.machines, entries: state.entries, workouts: state.workouts })); }
    catch { state.error = 'Speichern hat nicht geklappt.'; }
  };
  read();
  addEventListener('storage', (e) => { if (e.key === KEY) { read(); emit(); } });
  Object.assign(state, { local: true, phase: 'ready' });
  return { put: save, remove: save };
}

async function firebaseBackend(config) {
  const [{ initializeApp }, A, F] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
  const app = initializeApp(config);
  // ohne Popup-Anmeldung, spart das Nachladen fremder Skripte
  const auth = A.initializeAuth(app, { persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence] });
  auth.languageCode = 'de';
  const db = F.initializeFirestore(app, {
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
  });
  if (EMULATOR) {
    A.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    F.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }

  let stop = [];
  A.onAuthStateChanged(auth, (user) => {
    stop.forEach((fn) => fn());
    stop = [];
    Object.assign(state, { user, machines: {}, entries: {}, workouts: {}, pending: false, phase: user ? 'loading' : 'login' });
    emit();
    if (!user) return;
    const loaded = new Set();
    const pending = {};
    stop = KINDS.map((kind) =>
      F.onSnapshot(F.collection(db, 'users', user.uid, kind), { includeMetadataChanges: true }, (snap) => {
        state[kind] = Object.fromEntries(snap.docs.map((d) => [d.id, { ...d.data(), id: d.id }]));
        pending[kind] = snap.metadata.hasPendingWrites;
        state.pending = Object.values(pending).some(Boolean);
        loaded.add(kind);
        if (loaded.size === KINDS.length) state.phase = 'ready';
        emit();
      }, () => {
        state.phase = 'ready';
        setError('Die Daten konnten nicht geladen werden. Prüfe die Firestore-Regeln.');
      }));
  });

  const ref = (kind, id) => F.doc(db, 'users', state.user.uid, kind, id);
  // Ohne Empfang bleibt das Promise offen, Firestore holt das Schreiben später nach.
  const watch = (p) => p.catch(() => setError('Speichern wurde vom Server abgelehnt.'));
  return {
    put: (kind, { id, ...data }) => watch(F.setDoc(ref(kind, id), data)),
    remove: (kind, id) => watch(F.deleteDoc(ref(kind, id))),
    login: (email, password) => A.signInWithEmailAndPassword(auth, email, password),
    resetPassword: (email) => A.sendPasswordResetEmail(auth, email),
    logout: () => A.signOut(auth),
  };
}

export async function init() {
  const config = EMULATOR ? { apiKey: 'demo', projectId: 'demo-training', appId: 'demo' } : firebaseConfig;
  try { backend = config && !LOCAL ? await firebaseBackend(config) : localBackend(); }
  catch { state.phase = 'failed'; }
  emit();
}
