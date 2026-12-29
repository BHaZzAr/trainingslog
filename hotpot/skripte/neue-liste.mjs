// Erzeugt eine zufällige Listen-ID. Die ID gehört nur in den Link, der Hash in wrangler.jsonc.
import { createHash, randomBytes } from 'node:crypto';
const id = randomBytes(20).toString('hex');
console.log(`Pfad: /l/${id}\nHash: ${createHash('sha256').update(id).digest('hex')}`);
