import { DurableObject } from 'cloudflare:workers';
import seite from './seite.html';
import { BEREICHE, STARTBESTAND } from './daten.js';

const MAX_ARTIKEL = 500;
const MAX_NACHRICHT = 200_000;

const KOPF = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-cache',
};

// Speichert die zuletzt geladene Seite, damit sie auch ohne Empfang startet.
const SERVICE_WORKER = `
const SPEICHER = 'hotpot-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  const ausNetz = fetch(e.request).then(async (antwort) => {
    const speicher = await caches.open(SPEICHER);
    if (antwort.ok) await speicher.put(e.request.url, antwort.clone());
    else if (antwort.status === 404) await speicher.delete(e.request.url);
    return antwort;
  });
  e.waitUntil(ausNetz.catch(() => {}));
  e.respondWith((async () => {
    const alt = await caches.match(e.request.url);
    if (!alt) return ausNetz;
    const warten = new Promise((ok) => setTimeout(ok, 2500, alt));
    return Promise.race([ausNetz.then((a) => (a.status >= 500 ? alt : a), () => alt), warten]);
  })());
});
`;

const nichtGefunden = () => new Response(
  '<!DOCTYPE html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Nicht gefunden</title><p style="font:1.1rem system-ui;margin:2rem">Hier gibt es keine Liste. Bitte öffne den vollständigen Link, den du bekommen hast.</p></html>',
  { status: 404, headers: { ...KOPF, 'Content-Type': 'text/html; charset=utf-8' } },
);

async function sha256(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(anfrage, env) {
    const url = new URL(anfrage.url);
    if (url.pathname === '/sw.js') {
      return new Response(SERVICE_WORKER, { headers: { ...KOPF, 'Content-Type': 'text/javascript; charset=utf-8' } });
    }

    const [, id, ws] = url.pathname.match(/^\/l\/([0-9a-f]{40})(\/ws)?$/) ?? [];
    // Unbekannte IDs enden hier, ohne dass ein Durable Object entsteht.
    if (!id || !env.LISTEN.includes(await sha256(id))) return nichtGefunden();

    if (ws) {
      if (anfrage.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket erwartet', { status: 426 });
      return env.LISTE.get(env.LISTE.idFromName(id)).fetch(anfrage);
    }

    const nonce = crypto.randomUUID();
    return new Response(seite.replaceAll('__NONCE__', nonce), {
      headers: {
        ...KOPF,
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src data:; ` +
          `connect-src 'self' wss://${url.host}; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      },
    });
  },
};

const text = (wert, max) => (typeof wert === 'string' ? wert.trim().slice(0, max) : '');

export class Liste extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS artikel (
      id TEXT PRIMARY KEY, pos REAL, bereich TEXT, gruppe TEXT, name TEXT, hinweis TEXT,
      eigen INTEGER DEFAULT 0, erledigt INTEGER DEFAULT 0, geloescht INTEGER DEFAULT 0, zeit REAL DEFAULT 0)`);
    if (this.anzahl() === 0) {
      for (const a of STARTBESTAND) {
        this.sql.exec('INSERT INTO artikel (id, pos, bereich, gruppe, name, hinweis) VALUES (?, ?, ?, ?, ?, ?)',
          a.id, a.pos, a.bereich, a.gruppe, a.name, a.hinweis);
      }
    }
    // Beantwortet Lebenszeichen, ohne das ruhende Objekt zu wecken.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  anzahl() {
    return this.sql.exec('SELECT COUNT(*) AS n FROM artikel').one().n;
  }

  fetch() {
    const { 0: aussen, 1: innen } = new WebSocketPair();
    this.ctx.acceptWebSocket(innen);
    innen.send(JSON.stringify({
      voll: true, jetzt: Date.now(), artikel: this.sql.exec('SELECT * FROM artikel').toArray(),
    }));
    return new Response(null, { status: 101, webSocket: aussen });
  }

  webSocketMessage(ws, nachricht) {
    let aenderungen;
    try {
      if (typeof nachricht !== 'string' || nachricht.length > MAX_NACHRICHT) throw 0;
      aenderungen = JSON.parse(nachricht).aenderungen;
      if (!Array.isArray(aenderungen)) throw 0;
    } catch {
      return ws.close(1008, 'Ungültige Nachricht');
    }

    const neu = new Map();
    const bestaetigt = [];
    for (const a of aenderungen) {
      if (typeof a?.id !== 'string') continue;
      const ergebnis = this.uebernehmen(a);
      // Der Absender erfährt immer den gültigen Stand, auch wenn seine Änderung verliert.
      bestaetigt.push({ id: a.id, zeit: a.zeit, artikel: ergebnis.artikel });
      if (ergebnis.geaendert) neu.set(a.id, ergebnis.artikel);
    }
    ws.send(JSON.stringify({ bestaetigt }));
    if (!neu.size) return;
    const meldung = JSON.stringify({ artikel: [...neu.values()] });
    for (const anderer of this.ctx.getWebSockets()) {
      if (anderer !== ws) try { anderer.send(meldung); } catch { /* wird gerade getrennt */ }
    }
  }

  // Je Artikel gewinnt die jüngste Änderung.
  uebernehmen(a) {
    const lesen = () => this.sql.exec('SELECT * FROM artikel WHERE id = ?', a.id).toArray()[0] ?? null;
    const alt = lesen();
    if (!Number.isFinite(a.zeit) || a.zeit <= (alt?.zeit ?? 0)) return { artikel: alt };
    // Eine vorgehende Uhr darf spätere Änderungen der anderen nicht blockieren.
    const zeit = Math.min(a.zeit, Math.max(Date.now(), (alt?.zeit ?? 0) + 1));

    if (alt) {
      this.sql.exec('UPDATE artikel SET erledigt = ?, geloescht = ?, zeit = ? WHERE id = ?',
        a.erledigt ? 1 : 0, a.geloescht && alt.eigen ? 1 : 0, zeit, a.id);
    } else {
      const name = text(a.name, 80);
      if (!name || !BEREICHE.includes(a.bereich) || !/^neu-[0-9a-f]{32}$/.test(a.id) || this.anzahl() >= MAX_ARTIKEL) {
        return { artikel: null };
      }
      this.sql.exec('INSERT INTO artikel VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)',
        a.id, zeit, a.bereich, 'Ergänzt', name, text(a.hinweis, 80), a.erledigt ? 1 : 0, a.geloescht ? 1 : 0, zeit);
    }
    return { artikel: lesen(), geaendert: true };
  }

  webSocketClose(ws) {
    try { ws.close(); } catch { /* schon geschlossen */ }
  }
}
