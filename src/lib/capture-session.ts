import { MealDraftSchema, type MealDraft } from './nutrition';

export type CaptureOperation = 'picker' | 'analysis' | 'recordStart' | 'recordReady' | 'recording' | 'recordStop' | 'save';
export type CaptureTicket = { kind: CaptureOperation; generation: number; controller: AbortController };

// A ref-owned gate admits taps synchronously, before React can render disabled controls.
export function createCaptureSession() {
  let alive = true;
  let generation = 0;
  let current: CaptureTicket | null = null;
  let committed = false;
  const isCurrent = (ticket: CaptureTicket) => alive && current === ticket && ticket.generation === generation;
  function invalidate() {
    generation += 1;
    current?.controller.abort();
    current = null;
  }
  return {
    activate() { invalidate(); alive = true; committed = false; },
    begin(kind: CaptureOperation): CaptureTicket | null {
      if (!alive || committed || current) return null;
      current = { kind, generation, controller: new AbortController() };
      return current;
    },
    isCurrent,
    get operation() { return current?.kind ?? null; },
    transition(ticket: CaptureTicket, kind: CaptureOperation) {
      if (!isCurrent(ticket)) return false;
      ticket.kind = kind;
      return true;
    },
    finish(ticket: CaptureTicket) {
      if (!isCurrent(ticket)) return false;
      current = null;
      return true;
    },
    commit(ticket: CaptureTicket) {
      if (!isCurrent(ticket) || ticket.kind !== 'save') return false;
      committed = true;
      current = null;
      return true;
    },
    changeInput() {
      if (!alive || committed || (current && current.kind !== 'analysis')) return false;
      invalidate();
      return true;
    },
    dismiss() {
      if (current?.kind === 'save') return false;
      invalidate();
      alive = false;
      return true;
    },
    dispose() { invalidate(); alive = false; },
  };
}

// SDK 58's web permission getter may prompt, and stop() cannot clean a prepared,
// inactive recorder. Own browser tracks so permission approval never starts recording.
export function createBrowserVoiceRecorder() {
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let signal: AbortSignal | null = null;
  let cancel: (() => void) | null = null;
  const urls = new Set<string>();
  function stopTracks() { stream?.getTracks().forEach((track) => track.stop()); stream = null; }
  return {
    async prepare(nextSignal: AbortSignal) {
      if (typeof MediaRecorder === 'undefined' || !globalThis.navigator?.mediaDevices?.getUserMedia) throw new Error('Voice recording is unavailable in this browser. Type your meal instead.');
      const captured = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (nextSignal.aborted) { captured.getTracks().forEach((track) => track.stop()); return false; }
      stream = captured; signal = nextSignal;
      return true;
    },
    start(): Promise<string> {
      const captured = stream;
      if (!captured || signal?.aborted) return Promise.reject(new Error('Microphone is not ready. Try Voice again.'));
      const chunks: Blob[] = [];
      return new Promise<string>((resolve, reject) => {
        cancel = () => reject(new Error('Recording canceled.'));
        try {
          recorder = new MediaRecorder(captured);
          const current = recorder;
          current.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
          current.onerror = () => { stopTracks(); reject(new Error('Recording was interrupted. Try Voice again or type your meal.')); };
          current.onstop = () => {
            stopTracks();
            if (signal?.aborted) { reject(new Error('Recording canceled.')); return; }
            const blob = new Blob(chunks, { type: current.mimeType });
            if (!blob.size) { reject(new Error('No audio was captured. Try Voice again or type your meal.')); return; }
            const uri = URL.createObjectURL(blob); urls.add(uri); resolve(uri);
          };
          current.start();
        } catch (cause) { stopTracks(); reject(cause); }
      });
    },
    stop() { if (recorder?.state !== 'inactive') recorder?.stop(); },
    dispose() {
      cancel?.(); cancel = null;
      if (recorder) {
        recorder.onstop = null; recorder.onerror = null; recorder.ondataavailable = null;
        if (recorder.state !== 'inactive') { try { recorder.stop(); } catch {} }
        recorder = null;
      }
      stopTracks();
      urls.forEach((uri) => URL.revokeObjectURL(uri)); urls.clear();
    },
  };
}

export function captureQuantity(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const quantity = Number(normalized);
  return quantity >= 0.25 && quantity <= 20 && Number.isInteger(quantity * 4) ? quantity : null;
}

export function cloneCaptureDraft(draft: MealDraft): MealDraft {
  return { ...draft, items: draft.items.map((item) => ({ ...item })) };
}

export function reviewedSnapshot(draft: MealDraft, quantities: string[]) {
  const issues: string[] = [];
  const items = draft.items.map((item, index) => {
    const quantity = captureQuantity(quantities[index] ?? String(item.quantity));
    if (quantity === null) issues.push(`${item.name || `Item ${index + 1}`}: enter a quantity from 0.25 to 20 in steps of 0.25.`);
    return { ...item, name: item.name.trim(), portion: item.portion.trim(), quantity: quantity ?? item.quantity };
  });
  const parsed = MealDraftSchema.safeParse({ ...draft, title: draft.title.trim(), items });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [field, index, itemField] = issue.path;
      const label = field === 'items' && typeof index === 'number' ? `Item ${index + 1} ${String(itemField ?? '')}` : field === 'title' ? 'Meal title' : 'Meal items';
      issues.push(`${label}: ${issue.message}`);
    }
  }
  if (issues.length || !parsed.success) return { success: false as const, errors: issues };
  // The callback receives its own immutable snapshot, never the live editable state.
  parsed.data.items.forEach(Object.freeze);
  Object.freeze(parsed.data.items);
  Object.freeze(parsed.data);
  return { success: true as const, draft: parsed.data };
}
