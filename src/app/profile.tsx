import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type KeyDownEvent } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/app-icon';
import { getFoodMemory, getProfile, saveProfile, type Profile } from '@/lib/food-log';
import { GOALS, type FoodItem } from '@/lib/nutrition';
import { activities, dietaryPreferences, estimateTargets, genders, intentions, numericFields, profileToForm, validateProfileForm, type FormErrors, type NumericField, type ProfileForm } from '@/lib/profile-form';
// Screen-local colors keep this redesign independent of shared theme changes.
const palette = {
  canvas: '#F6F5EF', surface: '#FFFEFA', ink: '#20271E', muted: '#596457',
  forest: '#264534', sage: '#DDE8D8', line: '#E8E6DD', edge: '#83907E',
  danger: '#8D3329', disabled: '#E9EEE7', disabledInk: '#606B5D',
};

const blank: Profile = { age: null, gender: null, height_cm: null, weight_kg: null, activity: null, goal: 'awareness', diet: null, ...GOALS, onboarding_complete: 0 };
const sectionHeading = Platform.OS === 'web' ? { 'aria-level': 2 } : {};
const targetFields: { name: NumericField; label: string }[] = [{ name: 'calories', label: 'Energy · kcal / day' }, { name: 'protein', label: 'Protein · g / day' }, { name: 'carbs', label: 'Carbohydrate · g / day' }, { name: 'fat', label: 'Fat · g / day' }];
const bodyFields: { name: NumericField; label: string }[] = [{ name: 'age', label: 'Age · years' }, { name: 'height_cm', label: 'Height · cm' }, { name: 'weight_kg', label: 'Weight · kg' }];

export default function ProfileScreen() {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 360 || fontScale > 1.2;
  const initialized = useRef(false);
  const savingLock = useRef(false);
  const inputs = useRef<Partial<Record<keyof FormErrors, { focus: () => void } | null>>>({});
  const [form, setForm] = useState<ProfileForm | null>(null);
  const [baseline, setBaseline] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [memory, setMemory] = useState<FoodItem[] | null>(null);
  const [memoryError, setMemoryError] = useState(false);
  const [memoryRetry, setMemoryRetry] = useState(0);
  const [details, setDetails] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [pendingFocus, setPendingFocus] = useState<keyof FormErrors | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [saveError, setSaveError] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    // Once loaded, keep this screen's draft across tab changes, including failed saves.
    if (!initialized.current) {
      setLoadError(false);
      getProfile().then((profile) => {
        if (!active) return;
        const loaded = profileToForm(profile ?? blank);
        initialized.current = true;
        setForm(loaded);
        setBaseline(JSON.stringify(loaded));
      }).catch(() => { if (active) setLoadError(true); });
    }
    return () => { active = false; };
  // Retry restarts the focus-scoped read without resetting a loaded draft.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retry]));
  useFocusEffect(useCallback(() => {
    let active = true;
    setMemory(null);
    setMemoryError(false);
    getFoodMemory().then((foods) => { if (active) setMemory(foods); }).catch(() => { if (active) setMemoryError(true); });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Retry restarts this independent read.
  }, [memoryRetry]));
  useEffect(() => {
    if (pendingFocus && inputs.current[pendingFocus]) {
      inputs.current[pendingFocus]?.focus();
      setPendingFocus(null);
    }
  }, [pendingFocus, details]);

  const dirty = form != null && JSON.stringify(form) !== baseline;
  function change<K extends keyof ProfileForm>(field: K, value: ProfileForm[K]) {
    if (savingLock.current) return;
    setForm((current) => current && ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setStatus('');
    setSaveError(false);
  }
  function showErrors(next: FormErrors) {
    setErrors(next);
    setStatus('Check the highlighted fields. Your changes have not been saved.');
    if (next.age || next.height_cm || next.weight_kg || next.gender || next.activity) setDetails(true);
    const first = (['diet', 'goal', ...numericFields, 'gender', 'activity'] as const).find((field) => next[field]);
    if (first) setPendingFocus(first);
  }
  function calculate() {
    if (!form || savingLock.current) return;
    setSaveError(false);
    const result = estimateTargets(form);
    if (!result.ok) { showErrors(result.errors); return; }
    const values = profileToForm({ ...blank, ...result.targets });
    setForm({ ...form, calories: values.calories, protein: values.protein, carbs: values.carbs, fat: values.fat });
    setErrors({});
    setStatus('Approximate targets filled in. Review or edit them, then Save changes.');
  }
  async function save() {
    if (!form || savingLock.current) return;
    const result = validateProfileForm(form);
    if (!result.ok) { setSaveError(false); showErrors(result.errors); return; }
    savingLock.current = true;
    setSaving(true);
    setSaveError(false);
    setErrors({});
    setStatus('Saving changes…');
    try {
      const value = { ...result.value, onboarding_complete: 1 };
      await saveProfile(value);
      const saved = profileToForm(value);
      setForm(saved);
      setBaseline(JSON.stringify(saved));
      setStatus('Changes saved on this device.');
    } catch {
      setSaveError(true);
      setStatus('Could not save. Your edits are still here. Try saving again.');
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  }
  function field({ name, label }: { name: NumericField; label: string }) {
    return <Field key={name} name={name} label={label} value={form?.[name] ?? ''} error={errors[name]} disabled={saving} stacked={stacked} inputRef={(input) => { inputs.current[name] = input; }} onChange={(value) => change(name, value)} />;
  }

  return <SafeAreaView style={styles.safe} edges={['top']}>
    <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, { paddingHorizontal: width < 390 ? 20 : 24 }]}>
        <Text accessibilityRole="header" style={styles.title}>Profile</Text>
        <Text style={styles.intro}>Choose what helps you. You can log meals without adding body details or saving a profile.</Text>
        {!form ? loadError ? <View style={styles.group}>
          <Text accessibilityRole="alert" style={styles.error}>Could not load your profile. Existing details have not been replaced.</Text>
          <Control label="Try loading again" onPress={() => setRetry((value) => value + 1)} />
        </View> : <Text accessibilityState={{ busy: true }} style={styles.loading}>Loading your saved details…</Text> : <>
          <View style={styles.group}>
            <Text accessibilityRole="header" {...sectionHeading} style={styles.heading}>Preferences</Text>
            <View style={styles.preference}>
              <Text accessibilityRole="header" {...(Platform.OS === 'web' ? { 'aria-level': 3 } : {})} style={styles.label}>Dietary preference</Text>
              <Options firstRef={(input) => { inputs.current.diet = input; }} label="Dietary preference" values={dietaryPreferences} selected={form.diet} disabled={saving} onSelect={(diet) => change('diet', diet)} />
              {errors.diet && <Text style={styles.error}>{errors.diet}</Text>}
              {form.diet != null && <Control label="Clear dietary preference" disabled={saving} onPress={() => change('diet', null)} />}
            </View>
            <View style={styles.preference}>
              <Text accessibilityRole="header" {...(Platform.OS === 'web' ? { 'aria-level': 3 } : {})} style={styles.label}>Intention</Text>
              <Options firstRef={(input) => { inputs.current.goal = input; }} label="Intention" values={intentions} selected={form.goal} disabled={saving} onSelect={(goal) => change('goal', goal)} />
              {errors.goal && <Text style={styles.error}>{errors.goal}</Text>}
            </View>
          </View>
          <View style={styles.group}>
            <Text accessibilityRole="header" {...sectionHeading} style={styles.heading}>Daily targets</Text>
            <Text style={styles.body}>{form.onboarding_complete ? 'Your saved targets are editable references, not recommendations.' : 'These are starting defaults, not personal recommendations. Targets are not configured until you save.'}</Text>
            <Text style={styles.meta}>To save this form, enter a positive energy target and zero or more grams for each nutrient. For decimals, use a point or comma without digit grouping.</Text>
            <View style={styles.fields}>{targetFields.map(field)}</View>
            <Text style={styles.meta}>You can enter targets directly. The optional calculator fills approximate values for you to review before saving.</Text>
          </View>
          <View style={styles.group}>
            <Text accessibilityRole="header" {...sectionHeading} style={styles.heading}>Optional calculation details</Text>
            <Control label={details ? 'Hide calculation details' : 'Show calculation details'} expanded={details} disabled={saving} onPress={() => setDetails((value) => !value)} />
            {details && <>
              <Text style={styles.body}>Only needed for target calculation: age, height, weight, sex used by the formula, and activity. None is required to log meals.</Text>
              <Text style={styles.meta}>For adults 18 and older. This rough calculation is not a recommendation and does not account for pregnancy, breastfeeding, or medical needs. You can set targets manually instead.</Text>
              <View style={styles.fields}>{bodyFields.map(field)}</View>
              <Text style={styles.label}>Sex used by the formula</Text>
              <Options firstRef={(input) => { inputs.current.gender = input; }} label="Sex used by the formula" values={genders} selected={form.gender} disabled={saving} onSelect={(gender) => change('gender', gender)} />
              {errors.gender && <Text style={styles.error}>{errors.gender}</Text>}
              <Text style={styles.meta}>The existing formula uses female or male constants. If neither is appropriate, skip the calculator and enter targets directly.</Text>
              <Text style={styles.label}>Activity level</Text>
              <Options firstRef={(input) => { inputs.current.activity = input; }} label="Activity level" values={activities} selected={form.activity} disabled={saving} onSelect={(activity) => change('activity', activity)} />
              {errors.activity && <Text style={styles.error}>{errors.activity}</Text>}
              <Text style={styles.meta}>The calculation keeps a 1,200 kcal minimum, rounds maintenance energy to 50 kcal, and applies your intention. That minimum is a formula limit, not a safety guarantee.</Text>
              <Control label="Estimate targets" disabled={saving} onPress={calculate} />
              <Control label="Clear calculation details" disabled={saving} onPress={() => {
                if (savingLock.current) return;
                setForm((current) => current && ({ ...current, age: '', height_cm: '', weight_kg: '', gender: null, activity: null }));
                setErrors((current) => ({ ...current, age: undefined, height_cm: undefined, weight_kg: undefined, gender: undefined, activity: undefined }));
                setStatus('Calculation details cleared from this form. Save changes to update the stored profile.');
                setSaveError(false);
              }} />
            </>}
          </View>
          <View style={styles.group}>
            <Text accessibilityRole="header" {...sectionHeading} style={styles.heading}>Food memory</Text>
            {memoryError ? <>
              <Text style={styles.error}>Could not load remembered foods. This does not mean the memory is empty.</Text>
              <Control label="Try loading food memory again" onPress={() => setMemoryRetry((value) => value + 1)} />
            </> : memory == null ? <Text style={styles.body}>Loading food memory…</Text> : memory.length ? <>
              <Text style={styles.meta}>{memory.length.toLocaleString()} remembered {memory.length === 1 ? 'food' : 'foods'} · estimates, not verified nutrition</Text>
              {memory.map((food) => <View key={food.name} style={styles.food}>
                <Text style={styles.foodName}>{food.name}</Text>
                <Text style={styles.body}>{food.portion}</Text>
                <Text style={styles.meta}>About {Math.round(food.calories).toLocaleString()} kcal · {Math.round(food.protein).toLocaleString()} g protein</Text>
              </View>)}
            </> : <Text style={styles.body}>No remembered foods available. Corrections saved during meal review can help with later estimates.</Text>}
            <Text style={styles.meta}>Food memory is separate from journal entries. Deleting a meal does not erase a remembered correction. Forgetting individual foods is not available here.</Text>
          </View>
          <View style={styles.group}>
            <Text accessibilityRole="header" {...sectionHeading} style={styles.heading}>Storage and interpretation</Text>
            <Text style={styles.body}>Your saved journal and profile are stored on this device. Cloud interpretation sends the text, photo, or audio you submit to a service, along with your dietary preference and intention. The app currently sends all available food memory to the service; relevant matches are passed to the interpretation provider.</Text>
            <Text style={styles.meta}>Age, body measurements, activity, and daily targets are used here for calculation and are not included in interpretation requests. There is no cloud journal sync.</Text>
          </View>
          <View style={styles.footer}>
            <Text style={styles.meta}>{dirty ? 'Unsaved changes' : form.onboarding_complete ? 'No unsaved changes' : 'Defaults shown · not configured'}</Text>
            <Text accessibilityLiveRegion="polite" style={saveError ? styles.error : styles.body}>{status}</Text>
            <Control label={saving ? 'Saving changes…' : saveError ? 'Try saving again' : 'Save changes'} primary disabled={saving} busy={saving} onPress={save} />
          </View>
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function Field({ name, label, value, error, onChange, inputRef, disabled, stacked }: { name: NumericField; label: string; value: string; error?: string; onChange: (value: string) => void; inputRef: (input: ComponentRef<typeof TextInput> | null) => void; disabled: boolean; stacked: boolean }) {
  const [focused, setFocused] = useState(false);
  return <View style={[styles.field, stacked && styles.stacked]}>
    <Text nativeID={`${name}-label`} style={styles.label}>{label}</Text>
    <TextInput ref={inputRef} accessibilityLabel={label} accessibilityHint={error} {...(Platform.OS === 'web' ? { 'aria-labelledby': `${name}-label`, 'aria-invalid': !!error, 'aria-describedby': error ? `${name}-error` : undefined } : {})} keyboardType="decimal-pad" editable={!disabled} value={value} onChangeText={onChange} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={[styles.input, error && styles.invalid, focused && styles.focus, disabled && styles.disabled]} placeholder="Not entered" placeholderTextColor={palette.muted} underlineColorAndroid="transparent" />
    {error && <Text nativeID={`${name}-error`} style={styles.error}>{error}</Text>}
  </View>;
}

function Options({ label, values, selected, onSelect, disabled, firstRef }: { label: string; values: string[][]; selected: string | null; onSelect: (value: string) => void; disabled: boolean; firstRef: (input: ComponentRef<typeof View> | null) => void }) {
  const [focused, setFocused] = useState<string | null>(null);
  const refs = useRef<(ComponentRef<typeof View> | null)[]>([]);
  const selectedIndex = Math.max(0, values.findIndex(([value]) => value === selected));
  return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.options}>
    {values.map(([value, text], index) => <Pressable key={value} ref={(node) => { refs.current[index] = node; if (index === 0) firstRef(node); }} accessibilityRole="radio" accessibilityLabel={text} accessibilityState={{ checked: selected === value, disabled }} disabled={disabled} onPress={() => onSelect(value)} onFocus={() => setFocused(value)} onBlur={() => setFocused(null)} {...(Platform.OS === 'web' ? {
      tabIndex: index === selectedIndex ? 0 : -1,
      onKeyDown: (event: KeyDownEvent) => {
        const { key, isComposing } = event.nativeEvent;
        if (disabled || isComposing) return;
        if (key === ' ' || key === 'Spacebar') { event.preventDefault(); return; }
        if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'].includes(key)) return;
        event.preventDefault();
        const next = key === 'Home' ? 0 : key === 'End' ? values.length - 1 : (index + (key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 1) + values.length) % values.length;
        onSelect(values[next][0]);
        refs.current[next]?.focus();
      },
      onKeyUp: (event: KeyDownEvent) => {
        if (!disabled && !event.nativeEvent.isComposing && (event.nativeEvent.key === ' ' || event.nativeEvent.key === 'Spacebar')) {
          event.preventDefault();
          onSelect(value);
        }
      },
    } : {})} style={[styles.option, selected === value && styles.selected, disabled && styles.disabled, focused === value && styles.focus]}>
      <View style={styles.optionMark}>{selected === value && <AppIcon name="check" size={16} color={disabled ? palette.disabledInk : palette.forest} />}</View>
      <Text style={[styles.optionText, selected === value && styles.selectedText, disabled && styles.disabledText]}>{text}</Text>
    </Pressable>)}
  </View>;
}

function Control({ label, onPress, disabled = false, busy = false, primary = false, expanded }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean; primary?: boolean; expanded?: boolean }) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled, busy, expanded }} disabled={disabled} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={[styles.control, primary && styles.primary, disabled && styles.disabled, focused && styles.focus]}>
    <Text style={[styles.controlText, primary && styles.primaryText, disabled && styles.disabledText]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.canvas },
  page: { paddingTop: 20, paddingBottom: 40, maxWidth: 520, width: '100%', alignSelf: 'center' },
  title: { color: palette.ink, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.6 },
  intro: { color: palette.muted, fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 4 },
  loading: { color: palette.muted, fontSize: 15, lineHeight: 22, marginTop: 24 },
  group: { marginTop: 16, backgroundColor: palette.surface, borderRadius: 24, borderWidth: 1, borderColor: palette.line, padding: 16, gap: 12 },
  preference: { borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 12, gap: 8 },
  heading: { color: palette.ink, fontSize: 17, lineHeight: 23, fontWeight: '700' },
  body: { color: palette.ink, fontSize: 14, lineHeight: 20 },
  meta: { color: palette.muted, fontSize: 13, lineHeight: 18 },
  label: { color: palette.ink, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  fields: { borderTopWidth: 1, borderTopColor: palette.line },
  field: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8, rowGap: 6, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: palette.line },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  input: { minHeight: 48, minWidth: 96, borderWidth: 1, borderColor: palette.edge, borderRadius: 14, backgroundColor: palette.surface, paddingHorizontal: 10, paddingVertical: 8, color: palette.forest, fontSize: 16, lineHeight: 22, fontWeight: '600', textAlign: 'right', fontVariant: ['tabular-nums'] },
  invalid: { borderColor: palette.danger },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { minHeight: 48, maxWidth: '100%', flexBasis: '45%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: palette.line, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 10, backgroundColor: palette.surface },
  optionMark: { width: 16, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: palette.sage, borderColor: palette.forest },
  optionText: { color: palette.ink, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  selectedText: { color: palette.forest, fontWeight: '600' },
  control: { minHeight: 48, borderRadius: 14, backgroundColor: palette.canvas, padding: 10, justifyContent: 'center', alignItems: 'center' },
  controlText: { color: palette.forest, fontSize: 14, lineHeight: 20, fontWeight: '600', textAlign: 'center' },
  primary: { backgroundColor: palette.forest, minHeight: 52, borderRadius: 14 },
  primaryText: { color: palette.surface, fontSize: 16, lineHeight: 22 },
  disabled: { backgroundColor: palette.disabled, borderColor: palette.edge },
  disabledText: { color: palette.disabledInk },
  focus: { outlineColor: palette.forest, outlineWidth: 2, outlineOffset: 3 },
  error: { color: palette.danger, fontSize: 13, lineHeight: 18, width: '100%' },
  food: { borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 12, gap: 3 },
  foodName: { color: palette.ink, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  footer: { paddingTop: 20, marginTop: 4, gap: 8 },
});
