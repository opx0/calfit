import { readFileSync, writeFileSync, renameSync, unlinkSync, lstatSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

// Run from the project root. Never print the file, a value, or a caught error.
const file = '.env';
const temp = `.env.${randomUUID()}.tmp`;
let created = false;
try {
  if (!lstatSync(file).isFile()) throw new Error();
  const original = readFileSync(file);
  const source = original.toString('utf8');
  const legacy = /^[\t ]*(?:export[\t ]+)?gemini(?=[\t ]*=)/gm;
  const canonical = /^[\t ]*(?:export[\t ]+)?GEMINI_API_KEY(?=[\t ]*=)/gm;
  const legacyCount = [...source.matchAll(legacy)].length;
  const canonicalCount = [...source.matchAll(canonical)].length;
  if (canonicalCount === 1 && legacyCount === 0) {
    console.log('Provider variable already normalized; file unchanged.');
  } else if (legacyCount === 1 && canonicalCount === 0) {
    writeFileSync(temp, source.replace(legacy, (assignment) => assignment.replace(/gemini$/, 'GEMINI_API_KEY')), { flag: 'wx', mode: 0o600 });
    created = true;
    if (!lstatSync(file).isFile() || !readFileSync(file).equals(original)) throw new Error();
    renameSync(temp, file);
    created = false;
    console.log('Provider variable normalized.');
  } else {
    console.error('Provider variables missing or ambiguous; .env not changed.');
    process.exitCode = 1;
  }
} catch {
  console.error('Could not normalize provider variable; check local file permissions and rerun.');
  process.exitCode = 1;
} finally {
  if (created) {
    try { unlinkSync(temp); } catch { console.error('Could not remove the ignored private temporary file.'); }
  }
}
