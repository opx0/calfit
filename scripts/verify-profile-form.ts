import { estimateTargets, parseFormNumber, profileToForm, validateProfileForm } from '../src/lib/profile-form';
import type { Profile } from '../src/lib/food-log';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function equal(actual: unknown, expected: unknown, message: string) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${message}: ${JSON.stringify(actual)}`);
}
const profile: Profile = { age: null, gender: null, height_cm: null, weight_kg: null, activity: null, goal: 'awareness', diet: null, calories: 2000, protein: 120, carbs: 225, fat: 67, onboarding_complete: 0 };
const form = profileToForm(profile);
assert(form.age === '' && form.calories === '2000', 'blank optional details remain strings, not zero');
for (const invalid of ['', ' ', '-', '-1', 'NaN', 'Infinity', '1e3', '12kg', '1,234.5', '1.2.3', '0x10']) equal(parseFormNumber(invalid), null, `reject malformed decimal: ${invalid}`);
for (const [text, value] of [['0', 0], [' 70.5 ', 70.5], ['70,5', 70.5], ['.25', 0.25], [',25', 0.25]] as const) equal(parseFormNumber(text), value, `parse decimal: ${text}`);
const untouched = JSON.stringify(form);
const valid = validateProfileForm(form);
assert(valid.ok && valid.value.age === null, 'saving needs no body details or dietary preference');
equal(JSON.stringify(form), untouched, 'validation never changes the editing draft');
const localized = profileToForm({ ...profile, weight_kg: 70.125, protein: 95.5 });
const localizedResult = validateProfileForm(localized);
assert(localizedResult.ok && localizedResult.value.weight_kg === 70.125 && localizedResult.value.protein === 95.5, 'locally formatted decimal values round-trip without grouping');
const blanks = validateProfileForm({ ...form, calories: '', protein: '' });
assert(!blanks.ok && !!blanks.errors.calories && !!blanks.errors.protein, 'blank targets are invalid, not coerced to zero');
const zeroMacros = validateProfileForm({ ...form, protein: '0', carbs: '0', fat: '0' });
assert(zeroMacros.ok && zeroMacros.value.protein === 0, 'explicit zero macro targets are allowed');
assert(!validateProfileForm({ ...form, calories: '0' }).ok, 'energy must be positive');
for (const field of ['age', 'height_cm', 'weight_kg'] as const) {
  const result = validateProfileForm({ ...form, [field]: '0' });
  assert(!result.ok && !!result.errors[field], `optional ${field} must be positive when entered`);
}
assert(!validateProfileForm({ ...form, age: '25.5' }).ok, 'age is whole years');
assert(!validateProfileForm({ ...form, diet: 'unknown' }).ok, 'unknown option is not silently overwritten');
const missing = estimateTargets(form);
assert(!missing.ok && !!missing.errors.age && !!missing.errors.height_cm && !!missing.errors.weight_kg && !!missing.errors.gender && !!missing.errors.activity, 'calculator explains all required details');
const adult = { ...form, age: '30', height_cm: '180', weight_kg: '80', gender: 'male', activity: 'moderate' };
const calculated = estimateTargets({ ...adult, calories: '', protein: '', carbs: '', fat: '' });
assert(calculated.ok, 'calculator can fill blank targets');
equal(calculated.targets, { calories: 2750, protein: 128, carbs: 366, fat: 86 }, 'established adult formula and rounding retained');
const loss = estimateTargets({ ...adult, goal: 'fat_loss' });
assert(loss.ok && loss.targets.calories === 2400, 'fat loss adjustment retained');
const gain = estimateTargets({ ...adult, goal: 'muscle_gain' });
assert(gain.ok && gain.targets.calories === 2950 && gain.targets.protein === 144, 'muscle gain adjustment retained');
const minimum = estimateTargets({ ...adult, gender: 'female', age: '90', height_cm: '120', weight_kg: '35', activity: 'low', goal: 'fat_loss' });
assert(minimum.ok && minimum.targets.calories === 1200, 'established 1200 kcal calculation floor retained');
const minor = { ...adult, age: '17' };
assert(validateProfileForm(minor).ok, 'saving existing valid positive details is separate from calculator applicability');
const minorCalculation = estimateTargets(minor);
assert(!minorCalculation.ok && !!minorCalculation.errors.age, 'adult calculator does not calculate targets for under-18s');
const decimal = validateProfileForm({ ...form, weight_kg: '70,5', protein: '90.5' });
assert(decimal.ok && decimal.value.weight_kg === 70.5 && decimal.value.protein === 90.5, 'decimal strings are parsed only at validation');
const overflow = estimateTargets({ ...adult, weight_kg: '1' + '0'.repeat(308) });
assert(!overflow.ok && !!overflow.errors.weight_kg, 'calculator never presents nonfinite results');
console.log('Profile form: editing strings, optional details, explicit zeros, localized decimal parsing, validation, adult applicability, and unchanged target formula verified.');
