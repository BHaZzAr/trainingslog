// Baut die fertige Seite nach docs/, von dort liefert GitHub Pages sie aus.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const emulator = process.argv.includes('--emulator');
const local = process.argv.includes('--local'); // ohne Firebase, zum Testen der Oberfläche
const out = emulator ? '.emu/site' : local ? '.emu/local' : 'docs';
rmSync(out, { recursive: true, force: true });
await build({
  entryPoints: { app: 'src/app.js' }, outdir: out, bundle: true, splitting: true, format: 'esm',
  minify: true, target: 'es2022', legalComments: 'none', define: { EMULATOR: String(emulator), LOCAL: String(local) },
});
cpSync('static', out, { recursive: true });
writeFileSync(`${out}/.nojekyll`, '');
const files = readdirSync(out).filter((f) => f !== 'sw.js' && !f.startsWith('.')).sort();
const hash = createHash('sha256');
for (const f of [...files, 'sw.js']) hash.update(f).update(readFileSync(`${out}/${f}`));
writeFileSync(`${out}/sw.js`, readFileSync(`${out}/sw.js`, 'utf8')
  .replace("trainingslog-__VERSION__'", `trainingslog-${hash.digest('hex').slice(0, 12)}'`)
  .replace('= __FILES__', `= ${JSON.stringify(['./', ...files])}`));
console.log('Gebaut:', out, files.length, 'Dateien');
