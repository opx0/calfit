import { File } from 'expo-file-system';

import { getFoodMemory, getProfile } from './food-log';
import { MealDraftSchema, type MealDraft } from './nutrition';

async function checkedMeal(response: Response): Promise<MealDraft> {
  let body: unknown;
  try { body = await response.json(); }
  catch (cause) {
    if (cause instanceof Error && cause.name === 'AbortError') throw cause;
    throw new Error('Meal analysis returned an unreadable response. Please try again.');
  }
  if (!response.ok) {
    const message = body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' ? body.error : 'Meal analysis failed.';
    throw new Error(message);
  }
  const parsed = MealDraftSchema.safeParse(body);
  if (!parsed.success) throw new Error('The meal estimate could not be checked. Please try again.');
  return parsed.data;
}

function checkCancellation(signal?: AbortSignal) {
  if (!signal?.aborted) return;
  const error = new Error('Meal analysis canceled.');
  error.name = 'AbortError';
  throw error;
}

async function requestEstimate(options: RequestInit, signal?: AbortSignal): Promise<MealDraft> {
  checkCancellation(signal);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(cancel, 45_000);
  try {
    const response = await fetch('/api', { ...options, method: 'POST', signal: controller.signal });
    const draft = await checkedMeal(response);
    checkCancellation(signal);
    return draft;
  } catch (cause) {
    checkCancellation(signal);
    if (controller.signal.aborted) throw new Error('The estimate took too long. Your input is still here. Check your connection and try again.');
    if (cause instanceof TypeError) throw new Error('Could not reach meal analysis. Check your internet connection and try again. Your input is still here.');
    throw cause;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}

export async function interpretMeal(input: { text: string; image?: { data: string; mimeType: string } }, signal?: AbortSignal): Promise<MealDraft> {
  checkCancellation(signal);
  const [memory, profile] = await Promise.all([getFoodMemory(), getProfile()]);
  checkCancellation(signal);
  return requestEstimate({
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...input, memory, context: { diet: profile?.diet ?? undefined, goal: profile?.goal ?? undefined } }),
  }, signal);
}

export async function interpretAudio(uri: string, signal?: AbortSignal): Promise<MealDraft> {
  checkCancellation(signal);
  const [memory, profile] = await Promise.all([getFoodMemory(), getProfile()]);
  checkCancellation(signal);
  const form = new FormData();
  // Browser recordings are blob URLs; Expo File is a native filesystem API.
  if (uri.startsWith('blob:')) {
    const response = await fetch(uri, { signal });
    if (!response.ok) throw new Error('Could not read the recording. Record again or type your meal instead.');
    const audio = await response.blob();
    checkCancellation(signal);
    form.append('audio', audio, 'recording.webm');
  } else {
    form.append('audio', new File(uri));
  }
  form.append('memory', JSON.stringify(memory));
  form.append('context', JSON.stringify({ diet: profile?.diet ?? undefined, goal: profile?.goal ?? undefined }));
  return requestEstimate({ body: form }, signal);
}
