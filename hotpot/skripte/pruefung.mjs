// Prüft die App in echten Browsern, lokal oder veröffentlicht:
//   LISTE_URL=https://…/l/<ID einer Testliste> npm test
// Verändert die Liste. Daher nie mit der echten Liste aufrufen.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const url = process.env.LISTE_URL;
if (!url) throw new Error('LISTE_URL fehlt');
const bilder = process.env.BILDER;
const proxy = /localhost|127\.0\.0\.1/.test(url) ? undefined : process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY };
const browser = await chromium.launch({ proxy });
const fehler = [];

async function geraet(optionen = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, ...optionen });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => fehler.push(e.message));
  p.on('console', (m) => { if (/Content Security|Refused/.test(m.text())) fehler.push(m.text()); });
  const antwort = await p.goto(url);
  assert.equal(antwort.status(), 200);
  await p.locator('#status.an').waitFor();
  return { ctx, p, kopf: antwort.headers() };
}
const zeile = (p, name) => p.locator('.zeile', { hasText: name });
const haken = (p, name) => zeile(p, name).locator('input');
async function setzen(p, name) { await zeile(p, name).locator('label').tap(); }
async function bis(was, pruefung, ms = 15000) {
  const start = Date.now();
  while (!(await pruefung())) {
    if (Date.now() - start > ms) throw new Error('Zeit abgelaufen: ' + was);
    await new Promise((ok) => setTimeout(ok, 20));
  }
  return Date.now() - start;
}
async function ergaenzen(p, name, hinweis = '') {
  await p.click('#ergaenzen');
  await p.fill('#neu-name', name);
  await p.fill('#neu-hinweis', hinweis);
  await p.click('#neu .haupt');
}
const stand = (p) => p.evaluate(() => JSON.stringify(alle().map((a) => [a.id, a.name, a.erledigt, a.zeit])));
const offenLeer = (p) => p.evaluate(() => verbunden && !Object.keys(offen).length);
const ok = (t) => console.log('ok  ' + t);

const A = await geraet(), B = await geraet();
const a = A.p, b = B.p;

// Ausgangslage
assert.match(A.kopf['x-robots-tag'], /noindex/);
if (await a.locator('#zuruecksetzen').isVisible()) { await a.click('#zuruecksetzen'); await a.click('#frage .haupt'); }
await bis('leer', async () => /^0 von \d+ Zutaten$/.test(await b.textContent('#summe')));
assert.deepEqual(await a.locator('.tabs small').allTextContents(), ['0 von 23', '0 von 8', '0 von 7']);
assert.equal(await a.textContent('#summe'), '0 von 31 Zutaten');
ok('Bestand 23 / 8 / 7, Fortschritt zählt 31 Zutaten ohne Zubehör');

// 1. Gleichzeitig
await setzen(a, 'Sesampaste');
ok(`Haken kommt an (${await bis('Haken', () => haken(b, 'Sesampaste').isChecked())} ms)`);
await setzen(b, 'Sesampaste');
await bis('Haken weg', async () => !(await haken(a, 'Sesampaste').isChecked()));
ok('Haken entfernen kommt an');
const boese = '<img src=x onerror=alert(1)>';
await ergaenzen(a, boese, '<b>2</b>');
ok(`Ergänzter Artikel kommt an (${await bis('Ergänzen', async () => await zeile(b, boese).count() === 1)} ms)`);
assert.equal(await b.locator('#liste img').count(), 0);
assert.equal(await zeile(b, boese).locator('small').textContent(), '<b>2</b>');
ok('Eingabe erscheint als Text');
await zeile(b, boese).locator('button').tap();
ok(`Löschen kommt an (${await bis('Löschen', async () => await zeile(a, boese).count() === 0)} ms)`);
await b.click('#meldung button');
await bis('Rückgängig', async () => await zeile(a, boese).count() === 1);
await zeile(a, boese).locator('button').tap();
await bis('Löschen', async () => await zeile(b, boese).count() === 0);
ok('Rückgängig kommt an');

// 2. Offline
await A.ctx.setOffline(true);
await a.locator('#status', { hasText: 'Keine Verbindung' }).waitFor();
await setzen(a, 'Austernsauce');
await setzen(a, 'Reisnudeln');
await ergaenzen(a, 'Offline-Artikel');
await setzen(b, 'Sojasauce');
await setzen(b, 'Reisnudeln');
await new Promise((r) => setTimeout(r, 50));
await setzen(b, 'Reisnudeln'); // jüngste Änderung: Haken weg
await ergaenzen(b, 'Online-Artikel');
assert.match(await a.textContent('#status'), /3 Änderungen warten/);
await a.reload(); // Seite startet auch ohne Netz, Änderungen bleiben
await a.locator('#status', { hasText: '3 Änderungen warten' }).waitFor();
assert.equal(await haken(a, 'Austernsauce').isChecked(), true);
ok('Offline: Status sichtbar, Neuladen ohne Netz behält Änderungen');
await A.ctx.setOffline(false);
await bis('Abgleich', async () => await offenLeer(a) && await offenLeer(b) && await stand(a) === await stand(b));
assert.equal(await haken(a, 'Reisnudeln').isChecked(), false);
for (const n of ['Austernsauce', 'Sojasauce']) for (const p of [a, b]) assert.equal(await haken(p, n).isChecked(), true);
for (const n of ['Offline-Artikel', 'Online-Artikel']) for (const p of [a, b]) assert.equal(await zeile(p, n).count(), 1);
ok('Nach dem Abgleich gleicher Stand, jüngste Änderung gewinnt');

// 3. Neu laden, später dazukommen
const vorher = await stand(a);
await a.reload();
await a.locator('#status.an').waitFor();
assert.equal(await stand(a), vorher);
const C = await geraet({ colorScheme: 'dark' });
assert.equal(await stand(C.p), vorher);
ok('Neu geladen und später dazugekommen: Stand vollständig');

// 4. Darstellung bei 360 px
await ergaenzen(a, 'Donaudampfschifffahrtsgesellschaftskapitänsmützensuppengewürzmischung');
for (const t of ['hl', 'ed', 'zu']) {
  await a.click('#tab-' + t);
  assert.ok(await a.evaluate(() => document.documentElement.scrollWidth <= 360), 'seitliches Scrollen in ' + t);
  if (bilder) await a.screenshot({ path: `${bilder}/hell-${t}.png` });
}
await a.click('#tab-hl');
const klein = await a.evaluate(() => [...document.querySelectorAll('button, .zeile label')]
  .filter((e) => e.offsetParent).map((e) => [e.textContent, e.getBoundingClientRect()])
  .filter(([, r]) => r.width < 44 || r.height < 44).map(([t]) => t));
assert.deepEqual(klein, []);
if (bilder) {
  await a.evaluate(() => scrollTo(0, 9999)); await a.screenshot({ path: `${bilder}/hell-ende.png` });
  await C.p.screenshot({ path: `${bilder}/dunkel.png` });
  await C.p.click('#ergaenzen'); await C.p.screenshot({ path: `${bilder}/dunkel-dialog.png` }); await C.p.click('#neu [data-zu]');
}
ok('360 px ohne seitliches Scrollen, Touch-Flächen ab 44 px');

// Ausblenden und Zurücksetzen
await a.click('#ausblenden');
assert.equal(await zeile(a, 'Sojasauce').count(), 0);
assert.equal(await zeile(b, 'Sojasauce').count(), 1);
await a.click('#ausblenden');
await a.click('#zuruecksetzen');
await a.click('#frage [data-zu]');
assert.equal(await haken(a, 'Sojasauce').isChecked(), true);
await a.click('#zuruecksetzen');
await a.click('#frage .haupt');
await bis('Zurücksetzen', async () => /^0 von/.test(await b.textContent('#summe')));
ok('Ausblenden gilt nur lokal, Haken entfernen fragt nach und gilt überall');

// Zugriff
const falsch = url.replace(/[0-9a-f]{40}$/, '0'.repeat(40));
for (const u of [falsch, falsch + '/ws', new URL('/', url).href]) {
  assert.equal((await A.ctx.request.get(u)).status(), 404);
}
ok('Ohne gültige ID kein Zugriff');

// Aufräumen
for (let i = 0; i < 10 && await a.locator('.zeile button').count(); i++) await a.locator('.zeile button').first().tap();
await bis('Aufräumen', () => offenLeer(a));
assert.deepEqual(fehler, []);
ok('Keine Skriptfehler');
await browser.close();
