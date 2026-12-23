# Trainingslog

Web-App zum Mitschreiben von Krafttraining an Geräten. Sie zeigt pro Gerät die Werte vom letzten Mal und ein Ziel für heute.

Der Quellcode liegt in `src/` und `static/`, die fertige Seite in `docs/`. Nach jeder Änderung neu bauen:

```bash
npm install && npm test && npm run build
```

GitHub Pages liefert den Ordner `docs/` aus dem Branch `main` aus. Die Daten liegen in Cloud Firestore. `src/config.js` enthält die Zugangsdaten der Firebase-Web-App. Der Inhalt von `firestore.rules` muss in der Firebase-Konsole unter Firestore > Regeln veröffentlicht sein. Konten werden in der Firebase-Konsole unter Authentication angelegt, die App selbst bietet keine Registrierung an.

`node build.mjs --local` baut nach `.emu/local` eine Fassung ohne Firebase, um die Oberfläche auszuprobieren.
