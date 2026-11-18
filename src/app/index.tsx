import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/app-icon';
import { CaptureSheet } from '@/components/capture-sheet';
import { configuredTarget, MealEntry } from '@/components/meal-entry';
import { deleteMeal, getMeals, getProfile, saveMeal, type Meal, type Profile } from '@/lib/food-log';
import { totals, type MealDraft } from '@/lib/nutrition';
import { palette } from '@/lib/theme';
import DailyGlance from '@/widgets/daily-glance';
import QuickCapture from '@/widgets/quick-capture';

type Snapshot = { day: string; meals: Meal[]; profile: Profile | null };

export default function TodayScreen() {
  const { width, fontScale } = useWindowDimensions();
  const gutter = width < 390 ? 16 : 20;
  const [now, setNow] = useState(() => new Date());
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [capture, setCapture] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [widgetError, setWidgetError] = useState('');
  const [status, setStatus] = useState('');
  const [focused, setFocused] = useState('');
  const active = useRef(false);
  const request = useRef(0);
  const loadedDay = useRef('');
  const saveInFlight = useRef<Promise<void> | null>(null);
  const savedMessage = useRef('');
  const consumedCapture = useRef(false);
  const params = useLocalSearchParams<{ capture?: string | string[] }>();

  const refresh = useCallback(async (showLoading = false): Promise<void> => {
    if (!active.current) return;
    const id = ++request.current;
    const date = new Date();
    const key = date.toDateString();
    loadedDay.current = key;
    setNow(date);
    if (showLoading) setLoading(true);
    setError('');
    try {
      const [meals, profile] = await Promise.all([getMeals(date), getProfile()]);
      if (!active.current || id !== request.current || key !== new Date().toDateString()) return;
      setSnapshot({ day: key, meals, profile });
      setWidgetError('');
      try {
        const sum = totals(meals.flatMap((meal) => meal.items));
        const calorieTarget = configuredTarget(profile, 'calories');
        // shortcut: legacy widgets require targets; the widget owner must add a target-free snapshot before updating unconfigured profiles.
        if (calorieTarget !== null) DailyGlance.updateSnapshot({ remaining: Math.max(0, calorieTarget - sum.calories), protein: Math.round(sum.protein), proteinGoal: configuredTarget(profile, 'protein') ?? 0 });
        QuickCapture.updateSnapshot({ title: 'Log a meal' });
      } catch {
        setWidgetError('Your journal is loaded, but the home-screen widget could not update.');
      }
    } catch {
      if (active.current && id === request.current) setError('Could not refresh today’s journal. Any entries shown are from the last successful load.');
    } finally {
      if (active.current && id === request.current) setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    active.current = true;
    void refresh(true);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh(); });
    const rollover = setInterval(() => {
      if (loadedDay.current !== new Date().toDateString()) void refresh(true);
    }, 30_000);
    return () => { active.current = false; request.current += 1; subscription.remove(); clearInterval(rollover); };
  }, [refresh]));

  useFocusEffect(useCallback(() => {
    const requested = Array.isArray(params.capture) ? params.capture.includes('1') : params.capture === '1';
    if (!requested) { consumedCapture.current = false; return; }
    if (consumedCapture.current) return;
    consumedCapture.current = true;
    setStatus('');
    setCapture(true);
    router.setParams({ capture: undefined });
  }, [params.capture]));

  useEffect(() => {
    const message = [status, error || widgetError].filter(Boolean).join(' ');
    if (message && !capture && Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(message);
  }, [capture, error, widgetError, status]);

  async function addMeal(draft: MealDraft, photo: string | null) {
    if (saveInFlight.current) return saveInFlight.current;
    const operation = (async () => {
      const saved = await saveMeal(draft.title, draft.items, photo);
      // A durable write is success even if the subsequent read or widget update fails.
      savedMessage.current = 'Meal saved.';
      request.current += 1;
      if (active.current) {
        const date = new Date();
        setNow(date);
        setSnapshot((current) => current?.day === date.toDateString()
          ? { ...current, meals: [...current.meals.filter((meal) => meal.id !== saved.id), saved] }
          : current);
        setLoading(false);
        void refresh();
      }
    })();
    saveInFlight.current = operation;
    try { await operation; } finally { saveInFlight.current = null; }
  }

  function closeCapture() {
    setCapture(false);
    if (savedMessage.current) { setStatus(savedMessage.current); savedMessage.current = ''; }
  }

  async function removeMeal(id: number) {
    await deleteMeal(id);
    request.current += 1;
    if (!active.current) return;
    setSnapshot((current) => current ? { ...current, meals: current.meals.filter((meal) => meal.id !== id) } : current);
    setStatus('Meal deleted.');
    void refresh();
  }

  const current = snapshot?.day === now.toDateString() ? snapshot : null;
  const meals = current?.meals ?? [];
  const sum = totals(meals.flatMap((meal) => meal.items));
  const calorieTarget = configuredTarget(current?.profile ?? null, 'calories');
  const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(now);

  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.page, { paddingHorizontal: gutter }]}>
      <View style={styles.masthead}>
        <View style={styles.headingCopy}><Text style={styles.date}>{dateLabel}</Text><Text accessibilityRole="header" style={styles.title}>Today</Text></View>
        <View style={styles.brandBadge}><Text style={styles.brand}>CALFIT</Text></View>
      </View>
      <Text accessibilityLiveRegion="polite" style={[styles.status, (!status || capture) && styles.noMessage]}>{capture ? '' : status}</Text>
      <Text accessibilityLiveRegion="polite" style={[styles.error, !error && !widgetError && styles.noMessage]}>{error || widgetError}</Text>
      {error ? <Pressable accessibilityRole="button" onPress={() => void refresh(true)} onFocus={() => setFocused('retry')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.retry, pressed && styles.pressed, focused === 'retry' && styles.focus]}><Text style={styles.actionText}>Retry loading today</Text></Pressable> : null}
      {loading ? <View style={styles.loading}><ActivityIndicator color={palette.forest} accessibilityLabel="Loading today’s journal" /><Text style={styles.body}>Loading today’s journal…</Text></View> : null}
      {current && !loading ? <>
        <View style={styles.intake}>
          <View style={styles.intakeHead}><Text accessibilityRole="header" style={styles.intakeLabel}>Daily nutrition</Text><Text style={styles.estimateBadge}>Estimated</Text></View>
          <View style={styles.calorieRow}><Text style={styles.calories}>{sum.calories.toLocaleString()}</Text><Text style={styles.kcal}>kcal logged</Text></View>
          {calorieTarget !== null ? <Text style={styles.intakeMetadata}>Your daily target · {calorieTarget.toLocaleString()} kcal</Text> : <Pressable accessibilityRole="button" onPress={() => router.navigate('/profile')} onFocus={() => setFocused('goals')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.goalAction, pressed && styles.pressed, focused === 'goals' && styles.focus]}><Text style={styles.actionText}>Set your nutrition targets</Text><AppIcon name="next" size={16} /></Pressable>}
          <View style={styles.macros}>{(['protein', 'carbs', 'fat'] as const).map((key) => <View key={key} style={[styles.macro, fontScale > 1.3 && styles.macroWide]}>
            <Text style={styles.intakeMetadata}>{key === 'protein' ? 'Protein' : key === 'carbs' ? 'Carbs' : 'Fat'}</Text>
            <Text style={styles.macroValue}>{Math.round(sum[key]).toLocaleString()} g</Text>
            {configuredTarget(current.profile, key) !== null ? <Text style={styles.intakeMetadata}>Target {configuredTarget(current.profile, key)?.toLocaleString()} g</Text> : null}
          </View>)}</View>
        </View>
        <View style={styles.sectionHead}><View><Text accessibilityRole="header" style={styles.sectionTitle}>Your meals</Text><Text style={styles.metadata}>{meals.length.toLocaleString()} {meals.length === 1 ? 'entry' : 'entries'} today</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Open full journal" onPress={() => router.navigate('/journal')} onFocus={() => setFocused('journal')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.journalAction, pressed && styles.pressed, focused === 'journal' && styles.focus]}><Text style={styles.actionText}>Journal</Text><AppIcon name="next" size={16} /></Pressable></View>
        {meals.length === 0 ? <View style={styles.empty}>
          <View style={styles.emptyHeading}><AppIcon name="journal" size={22} /><Text style={styles.emptyTitle}>Your first meal goes here</Text></View>
          <Text style={styles.emptyBody}>Snap a photo, describe it, or use your voice. Review the estimate before saving.</Text>
        </View> : meals.map((meal) => <View key={meal.id} style={styles.mealCard}><MealEntry meal={meal} onDelete={removeMeal} /></View>)}
        <Text style={styles.disclaimer}>Logged estimates only, not a measure of your full day. Actual nutrition may vary.</Text>
      </> : null}
    </ScrollView>
    <View style={styles.dock}><View style={[styles.dockRail, { paddingHorizontal: gutter }]}><Pressable accessibilityRole="button" onPress={() => { setStatus(''); setCapture(true); }} onFocus={() => setFocused('capture')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.capture, pressed && styles.capturePressed, focused === 'capture' && styles.primaryFocus]}><View style={styles.captureIcon}><AppIcon name="camera" size={24} color={palette.surface} /></View><View style={styles.captureCopy}><Text style={styles.captureTitle}>Log a meal</Text><Text style={styles.captureHint}>Photo, text or voice · review before saving</Text></View><AppIcon name="add" size={22} color={palette.surface} /></Pressable></View></View>
    <CaptureSheet visible={capture} onClose={closeCapture} onSave={addMeal} />
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.canvas }, scroll: { flex: 1 },
  page: { paddingTop: 12, paddingBottom: 16, maxWidth: 520, width: '100%', alignSelf: 'center' },
  masthead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 }, headingCopy: { gap: 2 },
  brandBadge: { backgroundColor: palette.sage, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 10 },
  brand: { color: palette.forest, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, fontWeight: '700' },
  date: { color: palette.muted, fontSize: 13, lineHeight: 18, flexShrink: 1 },
  title: { color: palette.ink, fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.5 },
  sectionTitle: { color: palette.ink, fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { color: palette.muted, fontSize: 16, lineHeight: 23, marginTop: 8 }, metadata: { color: palette.muted, fontSize: 13, lineHeight: 18 },
  empty: { backgroundColor: palette.surface, borderRadius: 16, borderWidth: 1, borderColor: palette.line, padding: 18 },
  emptyTitle: { flexShrink: 1, color: palette.ink, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  emptyBody: { color: palette.muted, fontSize: 14, lineHeight: 21, marginTop: 6 },
  intake: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, borderRadius: 18, padding: 16, marginBottom: 16 },
  goalAction: { maxWidth: '100%', minHeight: 48, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, borderRadius: 8 },
  journalAction: { minHeight: 48, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10 },
  emptyHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  intakeHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  intakeLabel: { color: palette.ink, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  estimateBadge: { color: palette.forest, fontSize: 12, lineHeight: 18, backgroundColor: palette.sage, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  calorieRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8, rowGap: 4, marginTop: 12, marginBottom: 2 },
  calories: { maxWidth: '100%', color: palette.forest, fontSize: 36, lineHeight: 44, fontWeight: '600', letterSpacing: -1, fontVariant: ['tabular-nums'] }, kcal: { color: palette.muted, fontSize: 15, lineHeight: 22 },
  intakeMetadata: { color: palette.muted, fontSize: 13, lineHeight: 18 },
  macros: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 8, marginTop: 14 },
  macro: { flexGrow: 1, flexBasis: 72, minWidth: 72, gap: 4, backgroundColor: palette.canvas, borderRadius: 10, padding: 10 }, macroWide: { flexBasis: '100%' }, macroValue: { color: palette.forest, fontSize: 18, lineHeight: 24, fontWeight: '600', fontVariant: ['tabular-nums'] },
  sectionHead: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4, justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 },
  mealCard: { backgroundColor: palette.surface, borderRadius: 16, borderWidth: 1, borderColor: palette.line, borderLeftWidth: 3, borderLeftColor: palette.sage, paddingHorizontal: 14, marginBottom: 10, overflow: 'hidden' },
  disclaimer: { color: palette.muted, fontSize: 12, lineHeight: 18, marginTop: 12 },
  noMessage: { height: 0 }, loading: { paddingVertical: 24, alignItems: 'center' }, status: { color: palette.forest, fontSize: 13, lineHeight: 18 }, error: { color: palette.danger, fontSize: 13, lineHeight: 18 },
  retry: { minHeight: 48, paddingVertical: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: palette.edge, borderRadius: 12, alignSelf: 'flex-start', justifyContent: 'center', marginTop: 8, marginBottom: 16 },
  actionText: { flexShrink: 1, color: palette.forest, fontSize: 15, lineHeight: 20, fontWeight: '600' }, pressed: { backgroundColor: palette.sage },
  focus: { outlineColor: palette.forest, outlineWidth: 2, outlineStyle: 'solid', outlineOffset: 2 }, primaryFocus: { outlineColor: palette.forest, outlineWidth: 2, outlineStyle: 'solid', outlineOffset: 3 },
  dock: { backgroundColor: palette.canvas, paddingVertical: 8 }, dockRail: { maxWidth: 520, width: '100%', alignSelf: 'center' },
  captureCopy: { flex: 1, gap: 3 }, captureHint: { color: '#DDE8D8', fontSize: 12, lineHeight: 17 }, captureIcon: { paddingRight: 2 },
  capture: { minHeight: 52, paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: palette.forest, borderRadius: 16 }, capturePressed: { backgroundColor: '#1C3527' }, captureTitle: { color: palette.surface, fontSize: 15, lineHeight: 20, fontWeight: '600', flexShrink: 1 },
});
