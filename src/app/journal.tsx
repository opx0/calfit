import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/app-icon';
import { CaptureSheet } from '@/components/capture-sheet';
import { MealEntry, repeatMealDraft } from '@/components/meal-entry';
import { deleteMeal, getMeals, saveMeal, type Meal } from '@/lib/food-log';
import { totals, type MealDraft } from '@/lib/nutrition';
import { palette } from '@/lib/theme';

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function stepDay(day: Date, offset: number, today: Date) {
  const candidate = new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset);
  return candidate > startOfDay(today) ? startOfDay(today) : candidate;
}

type Snapshot = { day: string; meals: Meal[] };

export default function JournalScreen() {
  const { width, fontScale } = useWindowDimensions();
  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [today, setToday] = useState(() => startOfDay(new Date()));
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [repeatDraft, setRepeatDraft] = useState<MealDraft | null>(null);
  const [focused, setFocused] = useState('');
  const active = useRef(false);
  const request = useRef(0);
  const selectedDay = useRef(day.toDateString());
  const clockDay = useRef(today.toDateString());
  const savedMessage = useRef('');
  const saveInFlight = useRef<Promise<void> | null>(null);

  const load = useCallback(async (showLoading = true): Promise<void> => {
    if (!active.current) return;
    const key = day.toDateString();
    const id = ++request.current;
    if (showLoading) setLoading(true);
    setError('');
    try {
      const meals = await getMeals(day);
      if (!active.current || id !== request.current || selectedDay.current !== key) return;
      setSnapshot({ day: key, meals });
    } catch {
      if (active.current && id === request.current && selectedDay.current === key) setError('Could not refresh this date. Any entries shown are from the last successful load.');
    } finally {
      if (active.current && id === request.current && selectedDay.current === key) setLoading(false);
    }
  }, [day]);

  useFocusEffect(useCallback(() => {
    active.current = true;
    selectedDay.current = day.toDateString();
    function syncClock(showLoading = false) {
      const nextToday = startOfDay(new Date());
      const nextKey = nextToday.toDateString();
      const previousKey = clockDay.current;
      clockDay.current = nextKey;
      setToday(nextToday);
      if (day > nextToday || (nextKey !== previousKey && day.toDateString() === previousKey)) {
        selectedDay.current = nextKey;
        setLoading(true);
        setDay(nextToday);
      } else void load(showLoading);
    }
    syncClock(true);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') syncClock(); });
    const rollover = setInterval(() => { if (clockDay.current !== new Date().toDateString()) syncClock(); }, 30_000);
    return () => { active.current = false; request.current += 1; subscription.remove(); clearInterval(rollover); };
  }, [day, load]));

  useEffect(() => {
    const message = [status, error].filter(Boolean).join(' ');
    if (message && !repeatDraft && Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(message);
  }, [error, status, repeatDraft]);

  function selectDay(next: Date) {
    const currentToday = startOfDay(new Date());
    const bounded = next > currentToday ? currentToday : next;
    if (bounded.toDateString() === selectedDay.current) return;
    selectedDay.current = bounded.toDateString();
    request.current += 1;
    setLoading(true);
    setError('');
    setDay(bounded);
    setToday(currentToday);
  }

  function openRepeat(meal: Meal) {
    if (repeatDraft || saveInFlight.current) return;
    setStatus('');
    setRepeatDraft(repeatMealDraft(meal));
  }

  async function saveRepeat(draft: MealDraft, photo: string | null) {
    if (saveInFlight.current) return saveInFlight.current;
    const operation = (async () => {
      // The repeat draft has no old photo/date; photo can only come from a new attachment.
      const saved = await saveMeal(draft.title, draft.items, photo);
      const destination = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' }).format(new Date(saved.loggedAt));
      savedMessage.current = `Meal saved to today (${destination}). Your selected journal date has not changed.`;
      if (!active.current || selectedDay.current !== day.toDateString()) return;
      request.current += 1;
      setSnapshot((current) => current?.day === startOfDay(new Date(saved.loggedAt)).toDateString()
        ? { ...current, meals: [...current.meals.filter((meal) => meal.id !== saved.id), saved] }
        : current);
      void load(false);
    })();
    saveInFlight.current = operation;
    try { await operation; } finally { saveInFlight.current = null; }
  }

  function closeRepeat() {
    setRepeatDraft(null);
    if (savedMessage.current) { setStatus(savedMessage.current); savedMessage.current = ''; }
  }

  async function removeMeal(id: number) {
    await deleteMeal(id);
    if (!active.current || selectedDay.current !== day.toDateString()) return;
    request.current += 1;
    setSnapshot((current) => current ? { ...current, meals: current.meals.filter((meal) => meal.id !== id) } : current);
    setStatus('Meal deleted.');
    void load(false);
  }

  const isToday = day.toDateString() === today.toDateString();
  const current = snapshot?.day === day.toDateString() ? snapshot : null;
  const meals = current?.meals ?? [];
  const sum = totals(meals.flatMap((meal) => meal.items));
  const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(day);

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <ScrollView contentContainerStyle={[styles.page, { paddingHorizontal: width < 390 ? 16 : 20 }]}>
      <View style={styles.header}>
        <View style={styles.headerCopy}><Text style={styles.eyebrow}>Your food log</Text><Text accessibilityRole="header" style={styles.title}>Journal</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Return to today" disabled={isToday} accessibilityState={{ disabled: isToday }} onPress={() => selectDay(startOfDay(new Date()))} onFocus={() => setFocused('today')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.todayButton, pressed && styles.pressed, focused === 'today' && styles.focus, isToday && styles.disabled]}><Text style={[styles.actionText, isToday && styles.disabledText]}>Today</Text></Pressable>
      </View>
      <View style={styles.dateNavigator}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous day" onPress={() => selectDay(stepDay(day, -1, new Date()))} onFocus={() => setFocused('previous')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.dateButton, pressed && styles.pressed, focused === 'previous' && styles.focus]}><AppIcon name="previous" color={palette.forest} /></Pressable>
        <View style={styles.dateCopy}><Text style={styles.dateLabel}>{dateLabel}</Text>{isToday ? <Text style={styles.metadata}>Today</Text> : null}</View>
        <Pressable accessibilityRole="button" accessibilityLabel="Next day" accessibilityHint={isToday ? 'Future dates are not available.' : undefined} disabled={isToday} accessibilityState={{ disabled: isToday }} onPress={() => selectDay(stepDay(day, 1, new Date()))} onFocus={() => setFocused('next')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.dateButton, pressed && styles.pressed, focused === 'next' && styles.focus, isToday && styles.disabled]}><AppIcon name="next" color={isToday ? palette.disabledInk : palette.forest} /></Pressable>
      </View>
      <Text accessibilityLiveRegion="polite" style={[styles.status, (!status || repeatDraft !== null) && styles.noMessage]}>{repeatDraft ? '' : status}</Text>
      <Text accessibilityLiveRegion="polite" style={[styles.error, !error && styles.noMessage]}>{error}</Text>
      {error ? <Pressable accessibilityRole="button" onPress={() => void load()} onFocus={() => setFocused('retry')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.retry, pressed && styles.pressed, focused === 'retry' && styles.focus]}><Text style={styles.actionText}>Retry loading this date</Text></Pressable> : null}
      {loading ? <View style={styles.loading}><ActivityIndicator color={palette.forest} accessibilityLabel="Loading journal entries" /><Text style={styles.body}>Loading this date…</Text></View> : current ? <>
        <View style={styles.summaryCard}>
          <View style={styles.summaryHead}><Text accessibilityRole="header" style={styles.summaryLabel}>Daily nutrition</Text><Text style={styles.estimateBadge}>Estimated</Text></View>
          <View style={styles.calorieRow}><Text style={styles.calories}>{sum.calories.toLocaleString()}</Text><Text style={styles.metadata}>kcal logged</Text></View>
          <View style={styles.macros}>{(['protein', 'carbs', 'fat'] as const).map((key) => <View key={key} style={[styles.macro, fontScale > 1.3 && styles.macroWide]}>
            <Text style={styles.metadata}>{key === 'protein' ? 'Protein' : key === 'carbs' ? 'Carbs' : 'Fat'}</Text>
            <Text style={styles.macroValue}>{Math.round(sum[key]).toLocaleString()} g</Text>
          </View>)}</View>
        </View>
        <View style={styles.sectionHead}><Text accessibilityRole="header" style={styles.sectionTitle}>Meals</Text><Text style={styles.metadata}>{meals.length.toLocaleString()} {meals.length === 1 ? 'entry' : 'entries'}</Text></View>
        {meals.length === 0 ? <View style={styles.empty}><View style={styles.emptyHeading}><AppIcon name="journal" size={22} /><Text style={styles.emptyTitle}>No meals logged</Text></View><Text style={styles.body}>Nothing saved for this date. Browse another day, or log a meal for today.</Text><Pressable accessibilityRole="button" accessibilityLabel="Log a meal for today" onPress={() => router.navigate('/?capture=1')} onFocus={() => setFocused('capture')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.captureAction, pressed && styles.pressed, focused === 'capture' && styles.focus]}><AppIcon name="add" size={20} /><Text style={styles.actionText}>Log for today</Text></Pressable></View> : <>
          <View style={styles.entries}>{meals.map((meal) => <View key={meal.id} style={styles.mealCard}><MealEntry meal={meal} onDelete={removeMeal} onRepeat={openRepeat} /></View>)}</View>
          <Text style={styles.metadata}>Log again reviews a copy for today. The original stays on this date.</Text>
        </>}
      </> : null}
    </ScrollView>
    <CaptureSheet visible={repeatDraft !== null} initialDraft={repeatDraft} onClose={closeRepeat} onSave={saveRepeat} />
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.canvas }, page: { maxWidth: 520, width: '100%', alignSelf: 'center', paddingTop: 12, paddingBottom: 24 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 }, headerCopy: { gap: 2 },
  eyebrow: { color: palette.forest, fontSize: 13, lineHeight: 18 },
  title: { color: palette.ink, fontSize: 26, lineHeight: 32, letterSpacing: -0.5, fontWeight: '700' },
  dateNavigator: { backgroundColor: palette.surface, borderRadius: 14, borderWidth: 1, borderColor: palette.line, flexDirection: 'row', alignItems: 'center', gap: 4, padding: 2, marginBottom: 12 },
  dateButton: { minWidth: 48, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dateCopy: { flex: 1, minWidth: 0, gap: 4, alignItems: 'center' }, dateLabel: { color: palette.ink, fontSize: 16, lineHeight: 23, fontWeight: '600', textAlign: 'center' },
  todayButton: { minHeight: 48, minWidth: 80, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: palette.sage },
  actionText: { flexShrink: 1, color: palette.forest, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  summaryCard: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: 18, padding: 16, marginBottom: 16 },
  summaryHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  estimateBadge: { color: palette.forest, fontSize: 12, lineHeight: 18, backgroundColor: palette.sage, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  summaryLabel: { color: palette.ink, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  calorieRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8, marginTop: 8 },
  calories: { color: palette.forest, fontSize: 36, lineHeight: 44, fontWeight: '600', fontVariant: ['tabular-nums'] },
  macros: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  macro: { flexGrow: 1, flexBasis: 72, minWidth: 72, gap: 4, backgroundColor: palette.canvas, borderRadius: 10, padding: 10 }, macroWide: { flexBasis: '100%' }, macroValue: { color: palette.forest, fontSize: 18, lineHeight: 24, fontWeight: '600', fontVariant: ['tabular-nums'] },
  sectionHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 12 },
  sectionTitle: { color: palette.ink, fontSize: 18, lineHeight: 24, fontWeight: '600' }, metadata: { color: palette.muted, fontSize: 13, lineHeight: 18 },
  entries: { marginBottom: 4 }, mealCard: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: 16, borderLeftWidth: 3, borderLeftColor: palette.sage, paddingHorizontal: 14, marginBottom: 10, overflow: 'hidden' },
  empty: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: 16, padding: 18 },
  emptyHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  captureAction: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', minHeight: 48, paddingHorizontal: 12, marginTop: 12, borderRadius: 10, backgroundColor: palette.sage },
  emptyTitle: { flexShrink: 1, color: palette.ink, fontSize: 16, lineHeight: 22, fontWeight: '600', marginBottom: 6 }, body: { color: palette.muted, fontSize: 14, lineHeight: 21 },
  loading: { alignItems: 'center', gap: 12, paddingVertical: 24 },
  noMessage: { height: 0 }, status: { color: palette.forest, fontSize: 13, lineHeight: 18 }, error: { color: palette.danger, fontSize: 13, lineHeight: 18 },
  retry: { alignSelf: 'flex-start', minHeight: 48, paddingHorizontal: 12, paddingVertical: 12, justifyContent: 'center', borderWidth: 1, borderColor: palette.edge, borderRadius: 12, marginTop: 8, marginBottom: 16 },
  pressed: { backgroundColor: palette.sage }, disabled: { backgroundColor: palette.disabled }, disabledText: { color: palette.disabledInk },
  focus: { outlineColor: palette.forest, outlineWidth: 2, outlineStyle: 'solid', outlineOffset: 2 },
});
