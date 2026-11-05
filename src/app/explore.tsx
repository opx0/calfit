import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const week = [
  { day: 'M', calories: 1840 },
  { day: 'T', calories: 2120 },
  { day: 'W', calories: 1760 },
  { day: 'T', calories: 1980 },
  { day: 'F', calories: 880 },
  { day: 'S', calories: 0 },
  { day: 'S', calories: 0 },
];

export default function ProgressScreen() {
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.brand}>CALFIT</Text>
          <Text style={styles.date}>WEEK 45</Text>
        </View>

        <Text style={styles.title}>Your week</Text>
        <Text style={styles.subtitle}>A little consistency goes a long way.</Text>

        <View style={styles.chart}>
          <View style={styles.goalLine} />
          <View style={styles.bars}>
            {week.map((item, index) => (
              <View key={`${item.day}-${index}`} style={styles.dayColumn}>
                <View style={styles.barTrack}>
                  {item.calories > 0 && (
                    <View style={[styles.barFill, { height: `${(item.calories / 2500) * 100}%` }]} />
                  )}
                </View>
                <Text style={styles.dayLabel}>{item.day}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.goalLabel}>2,000 kcal goal</Text>
        </View>

        <View style={styles.summary}>
          <View style={styles.metric}>
            <Text style={styles.metricValue}>1,716</Text>
            <Text style={styles.metricLabel}>average kcal</Text>
          </View>
          <View style={styles.metric}>
            <Text style={styles.metricValue}>4 / 5</Text>
            <Text style={styles.metricLabel}>days on target</Text>
          </View>
        </View>

        <View style={styles.note}>
          <Text style={styles.noteTitle}>Steady is strong.</Text>
          <Text style={styles.noteBody}>Your weekly average is close to your daily goal.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 50 },
  brand: { color: '#171717', fontSize: 13, fontWeight: '800', letterSpacing: 2.2 },
  date: { color: '#747474', fontSize: 11, letterSpacing: 1.1 },
  title: { color: '#171717', fontSize: 34, fontWeight: '600', letterSpacing: -1.2 },
  subtitle: { color: '#747474', fontSize: 14, marginTop: 8 },
  chart: { height: 238, marginTop: 44, position: 'relative' },
  goalLine: { position: 'absolute', left: 0, right: 0, top: 72, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#A5A5A8', borderStyle: 'dashed' },
  bars: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6 },
  dayColumn: { width: 28, alignItems: 'center', justifyContent: 'flex-end' },
  barTrack: { width: 18, height: 176, justifyContent: 'flex-end', backgroundColor: '#F0F0F3', borderRadius: 10, overflow: 'hidden' },
  barFill: { width: '100%', backgroundColor: '#171717', borderRadius: 10 },
  dayLabel: { color: '#747474', fontSize: 11, marginTop: 12 },
  goalLabel: { position: 'absolute', top: 58, right: 0, color: '#747474', fontSize: 10, backgroundColor: '#FFFFFF', paddingLeft: 6 },
  summary: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#E6E6E8', paddingVertical: 22 },
  metric: { flex: 1, gap: 7 },
  metricValue: { color: '#171717', fontSize: 25, fontWeight: '600', letterSpacing: -0.6 },
  metricLabel: { color: '#747474', fontSize: 12 },
  note: { marginTop: 30 },
  noteTitle: { color: '#171717', fontSize: 17, fontWeight: '600' },
  noteBody: { color: '#747474', fontSize: 13, marginTop: 7, lineHeight: 19 },
});
