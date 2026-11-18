import { useCallback, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/app-icon';
import { getMeals } from '@/lib/food-log';
import { summarizeWeek, weekDates, type LoggedDay } from '@/lib/weekly-insights';

// Screen-local colors keep this redesign independent of shared theme changes.
const palette = {
  canvas: '#F6F5EF', surface: '#FFFEFA', ink: '#20271E', muted: '#596457',
  forest: '#264534', sage: '#DDE8D8', line: '#E8E6DD', edge: '#83907E', danger: '#8D3329',
};

const sectionHeading = Platform.OS === 'web' ? { 'aria-level': 2 } : {};
const fullDate = (date: Date) => date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const amount = (value: number) => Math.round(value).toLocaleString();

export default function InsightsScreen() {
  const { width, fontScale } = useWindowDimensions();
  const [retry, setRetry] = useState(0);
  const [focused, setFocused] = useState(false);
  const [week, setWeek] = useState<{ dates: Date[]; days: LoggedDay[] | null; error: boolean }>(() => ({ dates: weekDates(), days: null, error: false }));
  useFocusEffect(useCallback(() => {
    let active = true;
    let request = 0;
    let midnight: ReturnType<typeof setTimeout>;
    async function load() {
      const current = ++request;
      const dates = weekDates();
      setWeek({ dates, days: null, error: false });
      try {
        const days = await Promise.all(dates.map(async (date) => ({ date, meals: await getMeals(date) })));
        if (active && current === request) setWeek({ dates, days, error: false });
      } catch {
        if (active && current === request) setWeek({ dates, days: null, error: true });
      }
    }
    function scheduleMidnight() {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      midnight = setTimeout(() => { void load(); scheduleMidnight(); }, next.getTime() - now.getTime() + 100);
    }
    void load();
    scheduleMidnight();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') { clearTimeout(midnight); void load(); scheduleMidnight(); }
    });
    return () => { active = false; clearTimeout(midnight); subscription.remove(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Retry restarts the focus-scoped read.
  }, [retry]));
  const summary = week.days ? summarizeWeek(week.days) : null;
  const coverage = week.days?.map(({ date, meals }) => `${date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}: ${meals.length ? 'Logged' : 'No entry'}`).join('. ');

  return <SafeAreaView style={styles.safe} edges={['top']}>
    <ScrollView contentContainerStyle={[styles.page, { paddingHorizontal: width < 390 ? 20 : 24 }]}>
      <Text accessibilityRole="header" style={styles.title}>Insights</Text>
      <Text style={styles.range}>{fullDate(week.dates[0])} – {fullDate(week.dates[6])}</Text>
      {week.error ? <View style={styles.section}>
        <Text accessibilityRole="alert" style={styles.error}>Could not load this week. No summary is shown because the journal could not be read.</Text>
        <Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={[styles.retry, focused && styles.focus]}><Text style={styles.action}>Try again</Text></Pressable>
      </View> : !summary ? <Text accessibilityState={{ busy: true }} style={styles.loading}>Loading your seven-day journal…</Text> : <>
        <View style={styles.section}>
          <Text accessibilityRole="header" {...sectionHeading} style={styles.heading}>Logging coverage</Text>
          <View style={styles.coverageSummary}><Text style={styles.coverageValue}>{summary.loggedDays.toLocaleString()}<Text style={styles.coverageTotal}> / 7</Text></Text><Text style={styles.body}>days with entries</Text></View>
          <View accessible accessibilityRole="image" accessibilityLabel={coverage} style={styles.coverage}>
            {week.days?.map(({ date, meals }) => <View key={date.getTime()} style={[styles.day, { flexBasis: 28 * fontScale }]}>
              <Text style={styles.dayLabel}>{date.toLocaleDateString(undefined, { weekday: 'narrow' })}</Text>
              <View style={[styles.dayState, meals.length > 0 && styles.logged]}><AppIcon name={meals.length ? 'check' : 'minus'} size={16} color={meals.length ? palette.surface : palette.muted} /></View>
              <Text style={styles.dayDate}>{date.getDate()}</Text>
            </View>)}
          </View>
          <Text style={styles.meta}>✓ Logged · − No entry</Text>
          <Text style={styles.meta}>Logged means at least one saved entry. No entry means missing information, not zero intake.</Text>
        </View>
        {summary.average ? <View style={styles.section}>
          <Text accessibilityRole="header" {...sectionHeading} style={styles.heading}>{summary.loggedDays === 1 ? 'From 1 logged day' : `Average on ${summary.loggedDays.toLocaleString()} logged days`}</Text>
          {summary.loggedDays === 1 && <Text style={styles.body}>This isn’t a weekly pattern.</Text>}
          <Text style={styles.meta}>Estimated, from saved entries only</Text>
          <View style={styles.measures}>
            <View style={[styles.measure, { flexBasis: 120 * fontScale }]}><Text style={styles.measureLabel}>Energy</Text><Text style={styles.value}>{amount(summary.average.calories)}</Text><Text style={styles.meta}>kcal / logged day</Text></View>
            <View style={[styles.measure, { flexBasis: 120 * fontScale }]}><Text style={styles.measureLabel}>Protein</Text><Text style={styles.value}>{amount(summary.average.protein)}</Text><Text style={styles.meta}>g / logged day</Text></View>
          </View>
          <Text style={styles.meta}>These logs may not include everything you ate. Unlogged days are excluded from these averages.</Text>
        </View> : <Text style={styles.empty}>Weekly summaries appear after you log a meal.</Text>}
        {summary.contributors.length > 0 && <View style={styles.section}>
          <Text accessibilityRole="header" {...sectionHeading} style={styles.heading}>Top protein sources</Text>
          <Text style={styles.meta}>Estimated protein over this period. Quantities are the saved portion multipliers, not a count of meals.</Text>
          {summary.contributors.map((food) => <View key={food.name} style={styles.food}>
            <View style={styles.foodRow}><Text style={styles.foodName}>{food.name}</Text><Text style={styles.foodValue}>{amount(food.protein)} g protein</Text></View>
            <Text style={styles.meta}>Total portion multiplier: {food.quantity.toLocaleString(undefined, { maximumFractionDigits: 2 })}</Text>
          </View>)}
        </View>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.canvas },
  page: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingTop: 20, paddingBottom: 40 },
  title: { color: palette.ink, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.6 },
  range: { color: palette.muted, fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 4 },
  section: { marginTop: 16, backgroundColor: palette.surface, borderRadius: 24, borderWidth: 1, borderColor: palette.line, padding: 16, gap: 12 },
  heading: { color: palette.ink, fontSize: 17, lineHeight: 23, fontWeight: '700' },
  body: { color: palette.ink, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  meta: { color: palette.muted, fontSize: 13, lineHeight: 18 },
  loading: { marginTop: 24, color: palette.muted, fontSize: 15, lineHeight: 22 },
  coverageSummary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 },
  coverageValue: { color: palette.forest, fontSize: 28, lineHeight: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  coverageTotal: { color: palette.muted, fontSize: 20, fontWeight: '400' },
  coverage: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 4 },
  day: { flexBasis: 28, flexGrow: 1, alignItems: 'center', gap: 6, paddingVertical: 8 },
  dayLabel: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  dayDate: { color: palette.ink, fontSize: 13, lineHeight: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dayState: { minWidth: 28, minHeight: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.line },
  logged: { backgroundColor: palette.forest, borderColor: palette.forest },
  measures: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: palette.line, paddingVertical: 12 },
  measure: { flexGrow: 1, flexShrink: 1, gap: 4 },
  measureLabel: { color: palette.ink, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  value: { color: palette.forest, fontSize: 28, lineHeight: 34, fontWeight: '700', fontVariant: ['tabular-nums'] },
  empty: { marginTop: 16, backgroundColor: palette.sage, borderRadius: 24, padding: 20, color: palette.forest, fontSize: 15, lineHeight: 22 },
  food: { paddingTop: 12, borderTopWidth: 1, borderTopColor: palette.line, gap: 4 },
  foodRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  foodName: { color: palette.ink, fontSize: 15, lineHeight: 21, fontWeight: '600', flexShrink: 1 },
  foodValue: { color: palette.forest, fontSize: 14, lineHeight: 21, fontWeight: '600', fontVariant: ['tabular-nums'] },
  error: { color: palette.danger, fontSize: 14, lineHeight: 20 },
  retry: { minHeight: 48, borderWidth: 1, borderColor: palette.edge, borderRadius: 14, padding: 10, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.canvas },
  action: { color: palette.forest, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  focus: { outlineColor: palette.forest, outlineWidth: 2, outlineOffset: 3 },
});
