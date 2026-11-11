import type { Profile } from './food-log';

export const numericFields = ['calories', 'protein', 'carbs', 'fat', 'age', 'height_cm', 'weight_kg'] as const;
export type NumericField = typeof numericFields[number];
export type ProfileForm = Omit<Profile, NumericField> & Record<NumericField, string>;
export type FormErrors = Partial<Record<NumericField | 'gender' | 'activity' | 'diet' | 'goal', string>>;
export const intentions = [['awareness', 'Everyday awareness'], ['fat_loss', 'Fat loss'], ['muscle_gain', 'Muscle gain'], ['maintenance', 'Maintenance']];
export const dietaryPreferences = [['everything', 'Everything'], ['vegetarian', 'Vegetarian'], ['eggetarian', 'Eggetarian'], ['vegan', 'Vegan'], ['jain', 'Jain']];
export const activities = [['low', 'A little · mostly seated'], ['moderate', 'Some · moderately active'], ['high', 'A lot · very active']];
export const genders = [['female', 'Female'], ['male', 'Male']];

export function profileToForm(profile: Profile): ProfileForm {
  const text = (value: number | null) => value == null ? '' : value.toLocaleString(undefined, { useGrouping: false, numberingSystem: 'latn', maximumSignificantDigits: 21 });
  return { ...profile, calories: text(profile.calories), protein: text(profile.protein), carbs: text(profile.carbs), fat: text(profile.fat), age: text(profile.age), height_cm: text(profile.height_cm), weight_kg: text(profile.weight_kg) };
}

// Accept either decimal separator, but no grouping, exponent, or partial-number coercion.
export function parseFormNumber(text: string): number | null {
  const decimal = new Intl.NumberFormat(undefined, { numberingSystem: 'latn' }).formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';
  const value = text.trim().replace(decimal, '.');
  if (!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value)) return null;
  const number = Number(value.replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

type Validation = { ok: true; value: Profile } | { ok: false; errors: FormErrors };
export function validateProfileForm(form: ProfileForm, purpose: 'save' | 'calculate' = 'save'): Validation {
  const errors: FormErrors = {};
  function numeric(field: NumericField, required: boolean, positive: boolean, integer = false) {
    const text = form[field].trim();
    if (!text && !required) return null;
    const value = parseFormNumber(text);
    if (value == null || (positive ? value <= 0 : value < 0) || (integer && !Number.isInteger(value))) {
      errors[field] = integer ? 'Enter a positive whole number of years.' : positive ? 'Enter a number greater than zero.' : 'Enter zero or a positive number.';
      return null;
    }
    return value;
  }
  const calculating = purpose === 'calculate';
  const calories = calculating ? 0 : numeric('calories', true, true);
  const protein = calculating ? 0 : numeric('protein', true, false);
  const carbs = calculating ? 0 : numeric('carbs', true, false);
  const fat = calculating ? 0 : numeric('fat', true, false);
  const age = numeric('age', calculating, true, true);
  const height_cm = numeric('height_cm', calculating, true);
  const weight_kg = numeric('weight_kg', calculating, true);
  if (calculating && age != null && age < 18) errors.age = 'Target calculation is for adults aged 18 or older. You can enter targets manually.';
  for (const [field, choices] of [['gender', genders], ['activity', activities], ['diet', dietaryPreferences], ['goal', intentions]] as const) {
    const value = form[field];
    if ((calculating && (field === 'gender' || field === 'activity') && !value) || (value != null && !choices.some(([id]) => id === value))) {
      errors[field] = 'Choose one of the listed options.';
    }
  }
  if (Object.keys(errors).length || calories == null || protein == null || carbs == null || fat == null) return { ok: false, errors };
  return { ok: true, value: { ...form, age, height_cm, weight_kg, calories, protein, carbs, fat } };
}

export function estimateTargets(form: ProfileForm) {
  const result = validateProfileForm(form, 'calculate');
  if (!result.ok) return result;
  const profile = result.value;
  if (profile.age == null || profile.height_cm == null || profile.weight_kg == null) return { ok: false as const, errors: { age: 'Add age, height, and weight to calculate.' } };
  const bmr = 10 * profile.weight_kg + 6.25 * profile.height_cm - 5 * profile.age + (profile.gender === 'male' ? 5 : -161);
  const activity = profile.activity === 'high' ? 1.725 : profile.activity === 'moderate' ? 1.55 : 1.2;
  const maintenance = Math.round(bmr * activity / 50) * 50;
  const calories = Math.max(1200, maintenance + (profile.goal === 'fat_loss' ? -350 : profile.goal === 'muscle_gain' ? 200 : 0));
  const protein = Math.round(Math.min(profile.weight_kg * (profile.goal === 'muscle_gain' ? 1.8 : 1.6), calories * 0.35 / 4));
  const fat = Math.round(calories * 0.28 / 9);
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
  if (![calories, protein, fat, carbs].every(Number.isFinite)) return { ok: false as const, errors: { weight_kg: 'These details exceed the calculator range. Check your numbers.' } };
  return { ok: true as const, targets: { calories, protein, carbs, fat } };
}
