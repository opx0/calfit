import { FoodItemSchema, totals } from '../src/lib/nutrition';

// Run with bun --no-env-file. All production native imports are replaced before loading food-log.
const assertModule = 'node:assert/strict';
const { default: assert } = await import(assertModule);
const testModule = 'bun:test';
const sqliteModule = 'bun:sqlite';
const { mock } = await import(testModule);
const { Database } = await import(sqliteModule);
const raw = new Database(':memory:');
type Bind = string | number | null;
let openFailure = true;
let migrationFailure = true;
let readFailure = false;
let insertFailure = false;
let deleteFailure = false;
let memoryFailure = false;
let closeCalls = 0;
let openCalls = 0;
const insertError = new Error('synthetic insert failure');
const copyError = new Error('synthetic copy failure');
const adapter = {
  async execAsync(sql: string) { raw.exec(sql); },
  async getFirstAsync(sql: string, ...args: Bind[]) {
    if (readFailure) throw new Error('synthetic read failure');
    return raw.query(sql).get(...args);
  },
  async getAllAsync(sql: string, ...args: Bind[]) {
    if (readFailure) throw new Error('synthetic read failure');
    return raw.query(sql).all(...args);
  },
  async runAsync(sql: string, ...args: Bind[]) {
    if (sql.startsWith('INSERT INTO meals') && (insertFailure || (migrationFailure && args[0] === 'Second'))) throw insertError;
    if (sql.startsWith('DELETE FROM meals') && deleteFailure) throw new Error('synthetic delete failure');
    if (sql.includes('INSERT INTO food_memory') && memoryFailure) throw new Error('synthetic memory failure');
    const result = raw.query(sql).run(...args);
    return { lastInsertRowId: Number(result.lastInsertRowid), changes: result.changes };
  },
  async withTransactionAsync(task: () => Promise<void>) {
    raw.exec('BEGIN');
    try { await task(); raw.exec('COMMIT'); }
    catch (error) { raw.exec('ROLLBACK'); throw error; }
  },
  // Keep the synthetic in-memory fixture inspectable after failed initialization.
  async closeAsync() { closeCalls++; },
};
mock.module('expo-sqlite', () => ({
  async openDatabaseAsync() {
    openCalls++;
    if (openFailure) throw new Error('synthetic open failure');
    return adapter;
  },
}));
const platform = { OS: 'ios' };
mock.module('react-native', () => ({ Platform: platform }));
const files = new Map<string, string>();
const directories = new Set<string>();
let copyFailure = false;
let cleanupFailure = false;
let createFailure = false;
let copyCalls = 0;
let fileCalls = 0;
class MockDirectory {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    fileCalls++;
    this.uri = parts.map((part) => typeof part === 'string' ? part : part.uri).join('/');
  }
  create() { directories.add(this.uri); }
}
class MockFile extends MockDirectory {
  get exists() { return files.has(this.uri); }
  create() {
    if (createFailure) throw new Error('synthetic create failure');
    assert(!this.exists, 'reservation must never overwrite a pre-existing file');
    files.set(this.uri, '');
  }
  async copy(destination: MockFile, options: { overwrite?: boolean }) {
    copyCalls++;
    assert(options.overwrite, 'copy only overwrites the reservation owned by this save');
    assert(files.has(this.uri), 'source must exist in the synthetic filesystem');
    files.set(destination.uri, files.get(this.uri)!);
    if (copyFailure) throw copyError;
  }
  delete() {
    if (cleanupFailure) throw new Error('synthetic cleanup failure');
    assert(this.exists, 'delete checks file existence');
    files.delete(this.uri);
  }
}
mock.module('expo-file-system', () => ({ Directory: MockDirectory, File: MockFile, Paths: { document: 'file:///synthetic-documents' } }));

const now = new Date().toISOString();
raw.exec('CREATE TABLE food_entries (name TEXT, calories INTEGER, protein REAL, carbs REAL, fat REAL, logged_at TEXT)');
for (const [name, date] of [['First', now], ['Second', now], ['  ', now], ['Bad date', 'not-a-date'], ['Null date', null]]) {
  raw.query('INSERT INTO food_entries VALUES (?, 80, 3, 15, 1, ?)').run(name, date);
}
const { getMeals, saveMeal, deleteMeal, rememberFood, getFoodMemory, getProfile } = await import('../src/lib/food-log');
const item = FoodItemSchema.parse({ name: 'Toast', portion: '1 slice', quantity: 2.5, calories: 80, protein: 3, carbs: 15, fat: 1 });
const count = () => (raw.query('SELECT COUNT(*) AS count FROM meals').get() as { count: number }).count;
const warnings: unknown[][] = [];
const originalWarn = console.warn;
const originalFetch = globalThis.fetch;
const originalNow = Date.now;
console.warn = (...args: unknown[]) => { warnings.push(args); };
globalThis.fetch = async () => { throw new Error('Network forbidden in persistence verification'); };
try {
  await assert.rejects(getMeals(), /synthetic open failure/);
  openFailure = false;
  await assert.rejects(getMeals(), (error: unknown) => error === insertError);
  assert.equal(closeCalls, 1, 'failed initialized handle is closed');
  assert.equal(count(), 0, 'legacy import rolls back on insert failure');
  assert.equal(raw.query('PRAGMA user_version').get().user_version, 0, 'failed migration is not marked complete');
  migrationFailure = false;
  const migrated = await getMeals();
  assert.equal(openCalls, 3, 'failed initialization is retryable');
  assert.equal(migrated.length, 2, 'valid legacy meals survive malformed neighbors');
  assert.equal(migrated[0].items[0].quantity, 1);
  assert.equal(migrated[0].loggedAt, now, 'legacy timestamps preserved');
  assert.equal(raw.query('SELECT COUNT(*) AS count FROM food_entries').get().count, 5, 'original legacy records retained');
  assert.equal(raw.query('PRAGMA user_version').get().user_version, 1);
  await getMeals();
  assert.equal(count(), 2, 'legacy import runs once');
  assert.equal((await getProfile())?.calories, 2000, 'profile initialization remains compatible');

  const beforeInvalid = count();
  const beforeFiles = fileCalls;
  for (const [title, items] of [
    [' ', [item]], ['x'.repeat(121), [item]], ['Meal', []], ['Meal', Array(21).fill(item)],
    ['Meal', [{ ...item, name: ' ' }]], ['Meal', [{ ...item, portion: ' ' }]],
    ['Meal', [{ ...item, protein: Infinity }]], ['Meal', [{ ...item, quantity: NaN }]],
    ['Meal', [{ ...item, calories: -1 }]], ['Meal', [{ ...item, quantity: 21 }]],
  ] as [string, typeof item[]][]) {
    await assert.rejects(saveMeal(title, items, 'file:///synthetic-picker/photo.png'));
  }
  assert.equal(count(), beforeInvalid, 'invalid saves cannot reach the insert');
  assert.equal(fileCalls, beforeFiles, 'invalid saves never touch photos');

  const edited = { ...item, name: ' Toast ', portion: ' 1 slice ' };
  const pending = saveMeal('  Lunch  ', [edited]);
  edited.name = 'Changed while saving';
  edited.quantity = 20;
  const committed = await pending;
  assert.equal(committed.items[0].name, 'Toast', 'pending save owns a validated snapshot');
  assert.equal(committed.title, 'Lunch');
  assert.equal(committed.items[0].quantity, 2.5);
  assert.equal(committed.items[0].calories, 80, 'base nutrients are never pre-scaled');
  assert.equal(totals(committed.items).calories, 200);
  assert.deepEqual((await getMeals()).find((meal) => meal.id === committed.id), committed, 'committed result matches durable row');
  assert.notEqual(committed.items[0], edited, 'save snapshots input');

  // A committed save performs no refresh or memory read that could convert success to failure.
  readFailure = true;
  const independent = await saveMeal('No refresh required', [item]);
  await assert.rejects(getMeals(), /synthetic read failure/, 'read errors never become empty history');
  readFailure = false;
  memoryFailure = true;
  await assert.rejects(rememberFood(item), /synthetic memory failure/);
  assert((await getMeals()).some((meal) => meal.id === independent.id), 'ancillary failure cannot roll back a committed save');
  memoryFailure = false;
  await rememberFood({ ...item, quantity: 20 });
  const memory = await getFoodMemory();
  assert.deepEqual(memory[0], { ...item, name: 'toast', quantity: 1 }, 'memory stores base portion and nutrition, not quantity-scaled intake');
  raw.query('INSERT INTO food_memory (name, portion, calories, protein, carbs, fat) VALUES (?, ?, ?, ?, ?, ?)').run('broken', '1 serving', 6000, 3, 15, 1);
  assert.equal((await getFoodMemory()).length, 1, 'incompatible memory shapes are skipped individually');

  const source = 'file:///synthetic-picker/photo.PNG';
  files.set(source, 'synthetic photo bytes');
  Date.now = () => 1234567890000;
  const collision = 'file:///synthetic-documents/meal-photos/1234567890000-0.png';
  files.set(collision, 'pre-existing owned photo');
  const photo = await saveMeal('Photo', [item], source);
  assert(photo.photoUri?.endsWith('.png'), 'extension is preserved, not guessed as JPEG');
  assert.equal(files.get(photo.photoUri!), files.get(source));
  const secondPhoto = await saveMeal('Another photo', [item], source);
  Date.now = originalNow;
  assert.notEqual(photo.photoUri, secondPhoto.photoUri, 'separate owned destinations at the same timestamp');
  assert.equal(files.get(collision), 'pre-existing owned photo', 'filename collision never overwrites an existing photo');

  const beforeFailedSave = count();
  const ownedBeforeFailure = [...files.keys()].sort();
  insertFailure = true;
  await assert.rejects(saveMeal('Insert failure', [item], source), (error: unknown) => error === insertError);
  assert.equal(count(), beforeFailedSave);
  assert.deepEqual([...files.keys()].sort(), ownedBeforeFailure, 'insert failure cleans copied photo only');
  cleanupFailure = true;
  await assert.rejects(saveMeal('Insert and cleanup failure', [item], source), (error: unknown) => error === insertError, 'cleanup must not mask insert failure');
  cleanupFailure = false;
  insertFailure = false;
  const beforeCopyFailure = [...files.keys()].sort();
  copyFailure = true;
  await assert.rejects(saveMeal('Copy failure', [item], source), (error: unknown) => error === copyError);
  assert.deepEqual([...files.keys()].sort(), beforeCopyFailure, 'partially copied photo is cleaned');
  assert.equal(count(), beforeFailedSave);
  copyFailure = false;
  createFailure = true;
  await assert.rejects(saveMeal('Reservation failure', [item], source), /synthetic create failure/);
  assert.equal(count(), beforeFailedSave);
  createFailure = false;
  assert(files.has(source), 'picker original was never deleted');

  deleteFailure = true;
  await assert.rejects(deleteMeal(photo.id), /synthetic delete failure/);
  assert(files.has(photo.photoUri!), 'failed row deletion preserves owned photo');
  deleteFailure = false;
  await deleteMeal(photo.id);
  assert(!files.has(photo.photoUri!), 'successful deletion removes owned copy');
  assert(files.has(source), 'deletion never removes picker original');
  cleanupFailure = true;
  await deleteMeal(secondPhoto.id);
  cleanupFailure = false;
  assert(!(await getMeals()).some((meal) => meal.id === secondPhoto.id), 'ancillary unlink failure does not report failed row deletion');

  for (const uri of [source, 'file:///synthetic-documents/other.jpg', 'file:///synthetic-documents/meal-photos/../original.jpg', 'file:///synthetic-documents/meal-photos/%2e%2e/42.jpg', 'file:///synthetic-documents/meal-photos/not-owned.jpg']) {
    files.set(uri, 'must remain');
    const row = await saveMeal('Legacy external photo', [item]);
    raw.query('UPDATE meals SET photo_uri = ? WHERE id = ?').run(uri, row.id);
    await deleteMeal(row.id);
    assert(files.has(uri), `unowned URI retained: ${uri}`);
  }
  const legacyOwned = 'file:///synthetic-documents/meal-photos/123456789.jpg';
  files.set(legacyOwned, 'legacy owned photo');
  const sharedA = await saveMeal('Shared photo A', [item]);
  const sharedB = await saveMeal('Shared photo B', [item]);
  raw.query('UPDATE meals SET photo_uri = ? WHERE id IN (?, ?)').run(legacyOwned, sharedA.id, sharedB.id);
  await deleteMeal(sharedA.id);
  assert(files.has(legacyOwned), 'photo referenced by another meal is retained');
  await deleteMeal(sharedB.id);
  assert(!files.has(legacyOwned), 'legacy timestamp-named owned photo cleaned after last reference');

  platform.OS = 'web';
  const beforeWeb = fileCalls;
  for (const uri of ['blob:temporary-picker', 'data:image/png;base64,AA==', 'https://temporary.test/photo.png']) {
    const web = await saveMeal('Web analysis photo', [item], uri);
    assert.equal(web.photoUri, null, 'web picker URL must not be presented as durable');
    await deleteMeal(web.id);
  }
  assert.equal(fileCalls, beforeWeb, 'web saves and deletes use no native filesystem');
  platform.OS = 'ios';

  raw.exec('DELETE FROM meals');
  const legacyItem = { name: 'Roti', portion: '1 small', calories: 80, protein: 3, carbs: 15, fat: 1 };
  raw.query('INSERT INTO meals (title, items, logged_at) VALUES (?, ?, ?)').run('Legacy missing quantity', JSON.stringify([legacyItem]), now);
  for (const badItems of ['not-json', '{}', 'null', '[null]', '[]', JSON.stringify([{ ...item, portion: ' ' }])]) {
    raw.query('INSERT INTO meals (title, items, logged_at) VALUES (?, ?, ?)').run('Malformed', badItems, now);
  }
  const recovered = await getMeals();
  assert.equal(recovered.length, 1, 'malformed rows do not crash valid neighboring history');
  assert.equal(recovered[0].items[0].quantity, 1, 'missing legacy quantity defaults once');
  assert.equal(count(), 7, 'reading never removes malformed rows');
  raw.query('DELETE FROM meals WHERE id = ?').run(recovered[0].id);
  await assert.rejects(getMeals(), /Saved meals could not be read/, 'all-corrupt history is not reported as empty');
  assert.equal(count(), 6);
  assert(warnings.length > 0, 'recovery and cleanup failures are diagnosed');
  assert(copyCalls >= 4, 'photo failure paths exercised');
  console.log('Production food-log verified with in-memory SQLite and mocked native files: validation, migration rollback/retry/once, quantity, read recovery, commit boundaries, memory and photo ownership/failures.');
} finally {
  console.warn = originalWarn;
  globalThis.fetch = originalFetch;
  Date.now = originalNow;
  mock.restore();
  raw.close();
}
