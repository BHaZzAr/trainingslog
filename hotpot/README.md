# Hotpot-Einkaufsliste

Gemeinsame Einkaufsliste für mehrere Smartphones. Ein Cloudflare Worker liefert die Seite aus, ein Durable Object je Liste speichert den Stand und verteilt Änderungen über WebSockets. Das Trainingslog im Hauptordner ist davon unabhängig.

`src/worker.js` enthält den Server, `src/seite.html` die komplette Oberfläche und `src/daten.js` den Startbestand. Der Startbestand wird nur beim ersten Öffnen einer Liste übernommen.

## Listen und Zugriff

`npm run neue-liste` erzeugt eine zufällige ID und deren Hash. Der Hash kommt in `wrangler.jsonc` unter `LISTEN`, die ID steht nur im Link. Links und IDs gehören nicht ins Repository.

## Lokal starten und prüfen

```bash
npm install
npm run dev
LISTE_URL=http://localhost:8787/l/<ID einer Testliste> npm test
```

Die Prüfung braucht Playwright und verändert die Liste, daher immer eine eigene Testliste verwenden.

## Veröffentlichen und löschen

`npm run deploy` veröffentlicht die App, `npx wrangler delete` entfernt sie samt gespeicherten Listen. Beides braucht eine Anmeldung bei Cloudflare.
