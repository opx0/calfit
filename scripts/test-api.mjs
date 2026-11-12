import assert from 'node:assert/strict';
import { POST } from '../src/app/api+api.ts';
import { totals } from '../src/lib/nutrition.ts';

const draft = {
  title: 'Synthetic toast',
  items: [{ name: 'Toast', portion: '1 slice', quantity: 2, calories: 80, protein: 3, carbs: 14, fat: 1 }],
  note: 'Estimated from the meal description.',
};
const request = (body, contentType = 'application/json') => new Request('http://localhost/api', {
  method: 'POST', headers: { 'Content-Type': contentType }, body,
});
const json = (value) => request(JSON.stringify(value));
const valid = () => json({ text: 'two slices of toast', context: null });
const gemini = (text, finishReason = 'STOP') => Response.json({ candidates: [{ finishReason, content: { parts: [{ text }] } }] });
let called = 0;
let payload;
let reply = () => gemini(JSON.stringify(draft));

// Never contact a real provider, even if Bun loaded local credentials.
const originalFetch = globalThis.fetch;
const env = Object.fromEntries(['NODE_ENV', 'GEMINI_API_KEY', 'GEMINI_MODEL'].map((key) => [key, process.env[key]]));
try {
  process.env.NODE_ENV = 'development';
  process.env.GEMINI_API_KEY = 'fake-key-for-deterministic-test';
  delete process.env.GEMINI_MODEL;
  globalThis.fetch = async (_url, options) => {
    called++;
    payload = JSON.parse(options.body);
    return reply(options);
  };

  assert.equal((await POST(request('{'))).status, 400);
  assert.equal((await POST(json({ text: '   ' }))).status, 400);
  assert.equal((await POST(json({ text: 'x'.repeat(2001) }))).status, 400);
  assert.equal((await POST(json({ image: { mimeType: 'image/png', data: 'abc!' } }))).status, 400);
  assert.equal((await POST(request('meal', 'text/plain'))).status, 415);
  assert.equal((await POST(request(' '.repeat(17_000_001)))).status, 413); // No Content-Length header.
  assert.equal(called, 0);

  const memory = Array.from({ length: 45 }, (_, i) => ({ ...draft.items[0], name: `Unrelated food ${i}` }));
  memory.push({ ...draft.items[0], quantity: 1 });
  const success = await POST(json({ text: 'Two slices of toast', memory, context: { diet: null, goal: null } }));
  assert.equal(success.status, 200);
  assert.equal(totals((await success.json()).items).calories, 160);
  const context = JSON.parse(payload.contents[0].parts[0].text);
  assert.deepEqual(context.rememberedFoods.map((food) => food.name), ['Toast']);
  assert.deepEqual(context.dietaryContext, {});
  assert.ok(payload.generationConfig.responseJsonSchema);

  const form = new FormData();
  form.append('audio', new Blob([Uint8Array.of(82, 73, 70, 70)], { type: 'audio/wav' }), 'fixture.wav');
  assert.equal((await POST(new Request('http://localhost/api', { method: 'POST', body: form }))).status, 200);
  assert.equal(payload.contents[0].parts[1].inlineData.mimeType, 'audio/wav');
  assert.equal((await POST(json({ image: { mimeType: 'image/png', data: 'iVBORw==' } }))).status, 200);
  assert.equal(payload.contents[0].parts[1].inlineData.mimeType, 'image/png');

  reply = () => gemini(JSON.stringify({ title: 'Unknown meal', items: [], note: 'No food could be identified.' }));
  assert.equal((await POST(valid())).status, 422);
  reply = () => gemini('{');
  assert.equal((await POST(valid())).status, 502);
  reply = () => new Response('not JSON');
  assert.equal((await POST(valid())).status, 502);
  reply = () => new Response('x'.repeat(128_001));
  assert.equal((await POST(valid())).status, 502);
  reply = () => gemini(JSON.stringify(draft), 'MAX_TOKENS');
  assert.equal((await POST(valid())).status, 502);
  reply = () => gemini(JSON.stringify({ ...draft, items: [{ ...draft.items[0], quantity: undefined }] }));
  assert.equal((await POST(valid())).status, 502);
  reply = () => gemini(JSON.stringify({ ...draft, items: [{ ...draft.items[0], calories: 5001 }] }));
  assert.equal((await POST(valid())).status, 502);
  reply = () => new Response(null, { status: 429 });
  assert.equal((await POST(valid())).status, 429);
  reply = () => new Response(null, { status: 403 });
  assert.equal((await POST(valid())).status, 503);
  reply = () => new Response(null, { status: 504 });
  assert.equal((await POST(valid())).status, 504);
  reply = () => { throw new Error('simulated network failure'); };
  assert.equal((await POST(valid())).status, 502);

  const originalSetTimeout = globalThis.setTimeout;
  try {
    globalThis.setTimeout = (callback, delay, ...args) => originalSetTimeout(callback, delay === 30_000 ? 0 : delay, ...args);
    reply = ({ signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    assert.equal((await POST(valid())).status, 504);
  } finally {
    globalThis.setTimeout = originalSetTimeout;
  }

  delete process.env.GEMINI_API_KEY;
  assert.equal((await POST(valid())).status, 503);
  process.env.NODE_ENV = 'production';
  assert.equal((await POST(valid())).status, 404);
  console.log('Deterministic API boundary checks passed (provider mocked).');
} finally {
  globalThis.fetch = originalFetch;
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
