import { captureQuantity, cloneCaptureDraft, createBrowserVoiceRecorder, createCaptureSession, reviewedSnapshot } from '../src/lib/capture-session';
import type { MealDraft } from '../src/lib/nutrition';

let checks = 0;
function assert(condition: unknown, message: string): asserts condition {
  checks += 1;
  if (!condition) throw new Error(message);
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const fixture: MealDraft = {
  title: 'Synthetic meal',
  items: [{ name: 'Fixture food', portion: '1 serving', quantity: 1, calories: 100, protein: 5, carbs: 10, fat: 4 }],
  note: 'Synthetic estimate for deterministic checks only.',
};

// These are the same gate, final snapshot and quantity parser imported by CaptureSheet.
for (const operation of ['analysis', 'picker', 'recordStart', 'recordReady', 'save'] as const) {
  const session = createCaptureSession();
  const ticket = session.begin(operation);
  assert(ticket, `admit ${operation}`);
  for (const duplicate of ['analysis', 'picker', 'recordStart', 'recordReady', 'save'] as const) {
    assert(session.begin(duplicate) === null, `${operation} blocks duplicate/concurrent ${duplicate}`);
  }
  assert(session.finish(ticket), `finish ${operation}`);
  assert(!session.finish(ticket), `old ${operation} completion cannot finish twice`);
}

{
  const session = createCaptureSession();
  const old = session.begin('analysis');
  assert(old, 'old analysis admitted');
  const result = deferred<MealDraft>();
  let visibleDraft: MealDraft | null = null;
  let visibleError = '';
  const completion = result.promise.then((draft) => {
    if (session.isCurrent(old)) visibleDraft = draft;
  }).catch(() => {
    if (session.isCurrent(old)) visibleError = 'stale error';
  }).finally(() => { session.finish(old); });
  assert(session.changeInput(), 'typing invalidates in-flight analysis');
  assert(old.controller.signal.aborted, 'input edit aborts network signal');
  const latest = session.begin('analysis');
  assert(latest, 'new analysis allowed immediately after cancel');
  result.resolve(fixture);
  await completion;
  assert(visibleDraft === null && visibleError === '', 'stale result cannot write draft/error');
  assert(session.isCurrent(latest), 'old finally cannot unlock newer analysis');
  assert(session.finish(latest), 'latest finishes');
}

{
  const session = createCaptureSession();
  const ticket = session.begin('analysis');
  assert(ticket, 'pending request admitted');
  const result = deferred<MealDraft>();
  let errors = 0;
  const completion = result.promise.catch(() => { if (session.isCurrent(ticket)) errors += 1; });
  assert(session.dismiss(), 'analysis can be discarded');
  assert(ticket.controller.signal.aborted, 'dismiss aborts interpretation');
  session.activate(); // React effect replay / a new generation on the same gate.
  const reopened = session.begin('picker');
  assert(reopened, 'reopened session admits work');
  result.reject(new Error('delayed provider failure'));
  await completion;
  assert(errors === 0, 'closed/reopened session rejects stale error');
  assert(!session.finish(ticket) && session.isCurrent(reopened), 'stale finally does not release reopened picker');
}

{
  for (const operation of ['picker', 'recordStart', 'recordReady', 'recording', 'recordStop'] as const) {
    const session = createCaptureSession();
    const ticket = session.begin(operation);
    assert(ticket, `admit pending ${operation}`);
    session.dispose();
    assert(ticket.controller.signal.aborted && !session.isCurrent(ticket), `unmount invalidates ${operation}`);
    assert(!session.transition(ticket, 'recording'), 'stale permission/prepare completion cannot start recording');
    assert(!session.finish(ticket) && session.begin('analysis') === null, 'disposed sheet cannot write or start work');
  }
}

{
  const session = createCaptureSession();
  const ticket = session.begin('recordStart');
  assert(ticket && session.transition(ticket, 'recording'), 'record start transitions once');
  assert(session.begin('analysis') === null, 'recording blocks analysis');
  assert(session.transition(ticket, 'recordStop'), 'stop admitted synchronously');
  assert(session.operation === 'recordStop', 'second Voice tap cannot match recording and stop twice');
  assert(session.finish(ticket) && session.begin('analysis'), 'stopped recording is explicitly reviewable');
}

{
  const session = createCaptureSession();
  const draft = cloneCaptureDraft(fixture);
  draft.items[0].portion = 'Edited serving';
  assert(fixture.items[0].portion === '1 serving', 'repeat review never mutates original meal');
  const snapshot = reviewedSnapshot(draft, ['1.25']);
  assert(snapshot.success, 'validated review snapshot');
  const ticket = session.begin('save');
  assert(ticket, 'first Save admitted');
  assert(!session.dismiss() && !session.changeInput(), 'save blocks close, Back/Escape and input edits');
  const durable = deferred<void>();
  let writes = 0;
  let closes = 0;
  const saving = (async () => {
    writes += 1;
    await durable.promise;
    if (session.commit(ticket)) closes += 1;
  })();
  assert(session.begin('save') === null, 'rapid duplicate Save cannot create another write');
  draft.title = 'Later mutation'; draft.items[0].quantity = 20;
  assert(snapshot.draft.title === fixture.title && snapshot.draft.items[0].quantity === 1.25, 'snapshot is independent of subsequent state edits');
  assert(Object.isFrozen(snapshot.draft) && Object.isFrozen(snapshot.draft.items) && Object.isFrozen(snapshot.draft.items[0]), 'snapshot is deeply immutable');
  durable.resolve(); await saving;
  assert(writes === 1 && closes === 1 && session.begin('save') === null, 'committed save closes once and seals intent');
  assert(!session.commit(ticket), 'late success cannot close a reopened sheet twice');
}

{
  const session = createCaptureSession();
  const ticket = session.begin('save');
  assert(ticket, 'retryable save admitted');
  assert(session.finish(ticket) && session.begin('save'), 'failed save releases gate for explicit retry');
  const unmounted = createCaptureSession();
  const pending = unmounted.begin('save');
  assert(pending, 'pending durable write');
  unmounted.dispose();
  assert(!unmounted.commit(pending), 'external unmount cannot close a later session after durable write');
}

for (const value of ['0.25', '0.5', '1', '1.25', '20', ' 2,5 ']) {
  assert(captureQuantity(value) !== null, `accept quarter quantity ${value}`);
}
for (const value of ['', ' ', '0', '0.24', '20.25', 'NaN', 'Infinity', '-1', '1e1', '1.2', '1.', '0x10']) {
  assert(captureQuantity(value) === null, `reject invalid quantity ${value}`);
}
for (const value of ['', '0.3', '21']) assert(!reviewedSnapshot(fixture, [value]).success, 'invalid quantity blocks final save');
for (const change of [{ title: ' ' }, { items: [] }, { title: 'x'.repeat(121) }, { items: [{ ...fixture.items[0], portion: '' }] }, { items: [{ ...fixture.items[0], portion: 'x'.repeat(121) }] }]) {
  assert(!reviewedSnapshot({ ...fixture, ...change }, ['1']).success, 'schema-invalid final review shows errors rather than saving');
}
// A fake browser microphone exercises the actual track owner, not the SDK or hardware.
{
  const originals = ['navigator', 'MediaRecorder'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  let starts = 0;
  let stops = 0;
  let pendingStream = deferred<{ getTracks: () => { stop: () => void }[] }>();
  const fakeStream = () => ({ getTracks: () => [{ stop: () => { stops += 1; } }] });
  class FakeMediaRecorder {
    state = 'inactive';
    mimeType = 'audio/webm';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onerror: (() => void) | null = null;
    onstop: (() => void) | null = null;
    start() { starts += 1; this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      queueMicrotask(() => { this.ondataavailable?.({ data: new Blob(['synthetic audio']) }); this.onstop?.(); });
    }
  }
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: () => pendingStream.promise } } });
    Object.defineProperty(globalThis, 'MediaRecorder', { configurable: true, value: FakeMediaRecorder });
    const canceled = createBrowserVoiceRecorder();
    const controller = new AbortController();
    const delayedPermission = canceled.prepare(controller.signal);
    controller.abort(); canceled.dispose(); pendingStream.resolve(fakeStream());
    assert(!await delayedPermission && stops === 1 && starts === 0, 'late browser permission stops tracks without starting after close');

    pendingStream = deferred();
    const prepared = createBrowserVoiceRecorder();
    const preparation = prepared.prepare(new AbortController().signal);
    pendingStream.resolve(fakeStream());
    assert(await preparation && starts === 0, 'browser permission approval only prepares; never records or uploads');
    prepared.dispose();
    assert(Number(stops) === 2, 'closing prepared but inactive browser recorder stops microphone tracks');

    pendingStream = deferred();
    const voice = createBrowserVoiceRecorder();
    const ready = voice.prepare(new AbortController().signal); pendingStream.resolve(fakeStream()); await ready;
    const completion = voice.start();
    assert(Number(starts) === 1, 'explicit Start recording begins browser recording');
    voice.stop();
    const uri = await completion;
    assert(uri.startsWith('blob:') && Number(stops) === 3, 'Stop recording creates real-format audio blob and releases tracks');
    voice.dispose();

    pendingStream = deferred();
    const recording = createBrowserVoiceRecorder();
    const active = recording.prepare(new AbortController().signal); pendingStream.resolve(fakeStream()); await active;
    const interrupted = recording.start().then(() => false, () => true);
    recording.dispose();
    assert(await interrupted && Number(stops) === 4, 'unmount cancels pending recording completion and stops all tracks');
  } finally {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}
console.log(`Capture session: ${checks} deterministic checks passed; no provider, filesystem, database or device calls.`);
