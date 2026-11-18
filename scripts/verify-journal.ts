/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

import type { Meal, Profile } from '../src/lib/food-log';
import { GOALS, totals, type FoodItem } from '../src/lib/nutrition';

// Execute the actual pure declarations without loading native modules or touching a journal database.
function pureFunctions<T>(path: string, names: string[]): T {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declarations = source.statements.filter((statement) => ts.isFunctionDeclaration(statement) && names.includes(statement.name?.text ?? ''));
  assert.equal(declarations.length, names.length, `Find every tested declaration in ${path}`);
  const code = declarations.map((declaration) => declaration.getFullText(source)).join('\n');
  const compiled = ts.transpileModule(`${code}\nexport { ${names.join(', ')} };`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', compiled)(module, module.exports);
  return module.exports as T;
}

const { portionLabel, repeatMealDraft, configuredTarget } = pureFunctions<Pick<typeof import('../src/components/meal-entry'), 'portionLabel' | 'repeatMealDraft' | 'configuredTarget'>>('src/components/meal-entry.tsx', ['portionLabel', 'repeatMealDraft', 'configuredTarget']);
const { startOfDay, stepDay } = pureFunctions<{ startOfDay: (date: Date) => Date; stepDay: (date: Date, offset: number, today: Date) => Date }>('src/app/journal.tsx', ['startOfDay', 'stepDay']);

const item: FoodItem = { name: 'Synthetic oats', portion: '100 g', quantity: 2.5, calories: 100, protein: 4, carbs: 20, fat: 2 };
const original: Meal = { id: 123, title: 'Synthetic meal', loggedAt: '2020-01-02T10:00:00.000Z', photoUri: 'file:///synthetic-photo.jpg', items: [item] };
assert.equal(portionLabel(item), `${(2.5).toLocaleString()} × 100 g`, 'Show the real multiplier and original base portion');
assert.equal(portionLabel({ ...item, quantity: 0.25 }), `${(0.25).toLocaleString()} × 100 g`);
assert.equal(portionLabel({ ...item, quantity: 1.125 }), `${(1.125).toLocaleString()} × 100 g`, 'Do not round away a saved quantity edit');
const repeat = repeatMealDraft(original);
assert.deepEqual(repeat, { title: original.title, items: original.items }, 'Repeat preserves the reviewed estimates');
assert.notEqual(repeat.items, original.items);
assert.notEqual(repeat.items[0], original.items[0]);
assert.equal('photoUri' in repeat, false, 'Repeat never carries an old photo');
assert.equal('loggedAt' in repeat, false, 'Repeat never carries a historical timestamp');
repeat.items[0].quantity = 3;
assert.equal(original.items[0].quantity, 2.5, 'Review changes cannot mutate history');
assert.equal(totals(repeat.items).calories, 300);
assert.equal(totals(original.items).calories, 250);
assert.equal(totals([{ ...item, calories: 0 }]).calories, 0, 'A real zero-kcal entry remains a logged entry');

const profile: Profile = { age: null, gender: null, height_cm: null, weight_kg: null, activity: null, goal: 'awareness', diet: null, ...GOALS, onboarding_complete: 0 };
assert.equal(configuredTarget(null, 'calories'), null);
assert.equal(configuredTarget(profile, 'calories'), null, 'Database defaults are not personal targets');
assert.equal(configuredTarget({ ...profile, onboarding_complete: 1 }, 'calories'), GOALS.calories);
assert.equal(configuredTarget({ ...profile, onboarding_complete: 1, calories: 0 }, 'calories'), null);
assert.equal(configuredTarget({ ...profile, onboarding_complete: 1, protein: 0 }, 'protein'), 0, 'Explicit zero macro targets remain valid references');
for (const value of [-1, NaN, Infinity]) assert.equal(configuredTarget({ ...profile, onboarding_complete: 1, calories: value }, 'calories'), null);

function localParts(date: Date) { return [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours()]; }
const today = new Date(2024, 2, 1, 16, 20);
assert.deepEqual(localParts(startOfDay(today)), [2024, 3, 1, 0]);
assert.deepEqual(localParts(stepDay(today, -1, today)), [2024, 2, 29, 0], 'Leap day');
assert.deepEqual(localParts(stepDay(new Date(2024, 0, 1), -1, today)), [2023, 12, 31, 0], 'Year boundary');
assert.deepEqual(localParts(stepDay(today, 1, today)), [2024, 3, 1, 0], 'No future dates');
assert.deepEqual(localParts(stepDay(new Date(2024, 1, 29), 1, today)), [2024, 3, 1, 0], 'Today is reachable from history');
assert.deepEqual(localParts(stepDay(new Date(2024, 2, 10), 1, new Date(2024, 2, 12))), [2024, 3, 11, 0], 'Use local calendar arithmetic, not fixed 24-hour durations');
assert.equal(today.getHours(), 16, 'Date helpers do not mutate the caller’s date');

console.log('Journal self-check passed: portions, repeat isolation, configured targets, zero estimates, and local calendar boundaries.');
