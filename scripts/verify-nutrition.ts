import { FoodItemSchema, MealDraftSchema, totals } from '../src/lib/nutrition';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function equal(actual: unknown, expected: unknown, message: string) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), message);
}

const item = FoodItemSchema.parse({ name: 'Roti', portion: '1 small', calories: 80, protein: 3, carbs: 15, fat: 1 });
assert(item.quantity === 1, 'default quantity');
equal(totals([{ ...item, quantity: 0.5 }, { ...item, quantity: 1 }]), {
  calories: 120, protein: 4.5, carbs: 22.5, fat: 1.5,
}, 'quantity-aware totals');
equal(totals([]), { calories: 0, protein: 0, carbs: 0, fat: 0 }, 'empty totals');
assert(!FoodItemSchema.safeParse({ ...item, calories: -1 }).success, 'reject negative calories');
const draft = MealDraftSchema.parse({ title: '  Lunch  ', items: [{ ...item, name: ' Roti ', portion: ' 1 small ' }] });
equal([draft.title, draft.items[0].name, draft.items[0].portion], ['Lunch', 'Roti', '1 small'], 'trim identities');
for (const field of ['name', 'portion'] as const) {
  assert(!FoodItemSchema.safeParse({ ...item, [field]: ' \n ' }).success, `reject blank ${field}`);
  assert(!FoodItemSchema.safeParse({ ...item, [field]: 'x'.repeat(121) }).success, `bound ${field}`);
}
for (const field of ['quantity', 'calories', 'protein', 'carbs', 'fat'] as const) {
  for (const value of [NaN, Infinity, -Infinity]) {
    assert(!FoodItemSchema.safeParse({ ...item, [field]: value }).success, `reject nonfinite ${field}`);
  }
}
for (const change of [{ title: '  ' }, { title: 'x'.repeat(121) }, { items: [] }, { items: Array(21).fill(item) }]) {
  assert(!MealDraftSchema.safeParse({ ...draft, ...change }).success, 'reject invalid final draft');
}
assert(!FoodItemSchema.safeParse({ ...item, quantity: 0.24 }).success, 'minimum quantity');
assert(!FoodItemSchema.safeParse({ ...item, quantity: 20.01 }).success, 'maximum quantity');
equal(totals([{ ...item, quantity: 20 }]).calories, 1600, 'base nutrition is scaled once');
console.log('Nutrition validation, trimming, quantities, totals, defaults, and bounds verified.');
