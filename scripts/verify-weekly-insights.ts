import { summarizeWeek, weekDates } from '../src/lib/weekly-insights';
import type { Meal } from '../src/lib/food-log';
import type { FoodItem } from '../src/lib/nutrition';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function equal(actual: unknown, expected: unknown, message: string) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${message}: ${JSON.stringify(actual)}`);
}
const item: FoodItem = { name: 'Beans', portion: '1 bowl', quantity: 1, calories: 100, protein: 10, carbs: 12, fat: 1 };
function meal(items: FoodItem[]): Meal {
  return { id: 1, title: 'Meal', items, loggedAt: '2026-01-01T12:00:00Z', photoUri: null };
}
const dates = weekDates(new Date(2026, 0, 1, 0, 5));
equal(dates.map((date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]), [
  [2025, 12, 26], [2025, 12, 27], [2025, 12, 28], [2025, 12, 29], [2025, 12, 30], [2025, 12, 31], [2026, 1, 1],
], 'seven chronological local dates across a year boundary, including local today');
equal(weekDates(new Date(2026, 2, 11, 0, 15)).map((date) => date.getDate()), [5, 6, 7, 8, 9, 10, 11], 'spring DST calendar days');
equal(weekDates(new Date(2026, 10, 4, 23, 55)).map((date) => [date.getMonth() + 1, date.getDate()]), [[10, 29], [10, 30], [10, 31], [11, 1], [11, 2], [11, 3], [11, 4]], 'autumn DST calendar days');
const empty = dates.map((date) => ({ date, meals: [] as Meal[] }));
equal(summarizeWeek(empty), { loggedDays: 0, average: null, contributors: [] }, 'missing logs are not a zero average');
equal(summarizeWeek([]).average, null, 'no input days');
const zero = empty.map((day, index) => ({ ...day, meals: index === 3 ? [meal([{ ...item, calories: 0, protein: 0 }])] : [] }));
equal(summarizeWeek(zero), { loggedDays: 1, average: { calories: 0, protein: 0 }, contributors: [] }, 'a logged zero is different from missing; no zero-protein contributors');
const partial = empty.map((day, index) => ({ ...day, meals: index === 0 ? [meal([{ ...item, quantity: 2 }])] : index === 6 ? [meal([{ ...item, name: ' beans ', quantity: 0.5, calories: 400, protein: 40 }])] : [] }));
const summary = summarizeWeek(partial);
equal(summary.loggedDays, 2, 'coverage counts days, not meals or portions');
equal(summary.average, { calories: 200, protein: 20 }, 'quantity-aware average divides by two logged days, not seven');
equal(summary.contributors, [{ name: 'Beans', protein: 40, quantity: 2.5 }], 'case/space variants combine with quantity-aware protein and portion multiplier');
const many = summarizeWeek([{ date: dates[0], meals: [meal([
  { ...item, name: 'A', protein: 1 }, { ...item, name: 'B', protein: 2 }, { ...item, name: 'C', protein: 3 }, { ...item, name: 'D', protein: 4 },
])] }]);
equal(many.contributors.map((food) => food.name), ['D', 'C', 'B'], 'largest three protein contributors, descending');
console.log('Weekly insights: zero/missing, one day, partial week, quantities, contributor ranking, local dates, and DST verified.');
