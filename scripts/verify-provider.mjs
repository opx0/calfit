import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MealDraftSchema } from '../src/lib/nutrition.ts';

// Makes exactly one localhost request, with no retries and no external input files.
const mode = process.argv[2];
const syntheticMeal = 'Two slices of plain toast and one fried egg.';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240" width="320" height="240"><rect width="320" height="240" fill="#497568"/><ellipse cx="160" cy="120" rx="138" ry="101" fill="#fffaf0"/><path d="M74 151h83v-61c22-40-110-45-102-8l9 11z" fill="#ce9150" stroke="#944d29" stroke-width="7"/><path d="M102 167h85v-64c26-40-113-42-106-7l12 15z" fill="#e1af72" stroke="#944d29" stroke-width="7"/><path d="M197 98c18-34 71-12 81 8 26 49-38 59-61 47-28 5-42-33-20-55z" fill="#ffffff" stroke="#ddd8cb" stroke-width="3"/><circle cx="237" cy="117" r="21" fill="#f8b534"/></svg>`;
let directory;
try {
  let options;
  if (mode === 'text' && process.argv.length === 3) {
    options = { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: syntheticMeal }) };
  } else if (mode === 'photo' && process.argv.length === 3) {
    const png = spawnSync('magick', ['svg:-', 'png:-'], { input: svg, timeout: 10_000 });
    if (png.status !== 0 || !png.stdout?.length) throw new Error('Synthetic photo needs ImageMagick (magick). No request made.');
    options = { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: { mimeType: 'image/png', data: png.stdout.toString('base64') } }) };
  } else if (mode === 'audio' && process.argv.length === 3) {
    directory = mkdtempSync(join(tmpdir(), 'calfit-synthetic-'));
    const file = join(directory, 'meal.wav');
    const speech = spawnSync('espeak', ['-w', file, syntheticMeal], { timeout: 10_000 });
    if (speech.status !== 0) throw new Error('Synthetic audio needs espeak. No request made.');
    const audio = readFileSync(file);
    const form = new FormData();
    form.append('audio', new Blob([audio], { type: 'audio/wav' }), 'synthetic-meal.wav');
    options = { body: form };
  } else {
    throw new Error('Usage: bun scripts/verify-provider.mjs text|photo|audio');
  }

  let response;
  try {
    response = await fetch('http://127.0.0.1:8081/api', { ...options, method: 'POST', redirect: 'error', signal: AbortSignal.timeout(45_000) });
  } catch {
    throw new Error('Local request failed or timed out. Check that Metro is listening on 127.0.0.1:8081.');
  }
  console.log(`${mode}: localhost HTTP ${response.status}`);
  if (!response.ok) {
    await response.body?.cancel();
    process.exitCode = 1;
  } else {
    const draft = MealDraftSchema.safeParse(await response.json().catch(() => null));
    const names = draft.success ? draft.data.items.map(({ name }) => name).join(' ') : '';
    if (!draft.success || !draft.data.note || !/egg/i.test(names) || !/toast|bread/i.test(names)) {
      throw new Error('Draft did not match the synthetic meal or draft contract.');
    }
    console.log(`${mode}: synthetic meal and draft contract matched.`);
  }
} catch (error) {
  const safeMessages = [
    'Synthetic photo needs ImageMagick (magick). No request made.',
    'Synthetic audio needs espeak. No request made.',
    'Usage: bun scripts/verify-provider.mjs text|photo|audio',
    'Local request failed or timed out. Check that Metro is listening on 127.0.0.1:8081.',
    'Draft did not match the synthetic meal or draft contract.',
  ];
  console.error(safeMessages.includes(error?.message) ? error.message : 'Provider verification failed.');
  process.exitCode = 1;
} finally {
  if (directory) rmSync(directory, { recursive: true, force: true });
}
