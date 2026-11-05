import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/hooks/use-theme';

const GOAL = 2000;

const quickFoods = [
  { name: 'Greek yogurt', calories: 170, protein: 17, carbs: 12, fat: 5 },
  { name: 'Banana', calories: 105, protein: 1, carbs: 27, fat: 0 },
  { name: 'Almonds', calories: 160, protein: 6, carbs: 6, fat: 14 },
];

type Food = (typeof quickFoods)[number];

export default function HomeScreen() {
  const theme = useTheme();
  const [foods, setFoods] = useState<Food[]>([]);
  const [showQuickAdd, setShowQuickAdd] = useState(false);

  const consumed = 880 + foods.reduce((sum, food) => sum + food.calories, 0);
  const remaining = Math.max(GOAL - consumed, 0);
  const protein = 54 + foods.reduce((sum, food) => sum + food.protein, 0);
  const carbs = 92 + foods.reduce((sum, food) => sum + food.carbs, 0);
  const fat = 28 + foods.reduce((sum, food) => sum + food.fat, 0);
  const today = new Intl.DateTimeFormat('en', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(new Date());

  function addFood(food: Food) {
    setFoods((current) => [...current, food]);
    setShowQuickAdd(false);
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View>
            <Text style={[styles.brand, { color: theme.text }]}>CALFIT</Text>
            <Text style={[styles.date, { color: theme.textSecondary }]}>{today.toUpperCase()}</Text>
          </View>
          <View style={[styles.avatar, { backgroundColor: theme.backgroundElement }]}><Text style={[styles.avatarText, { color: theme.text }]}>C</Text></View>
        </View>

        <View style={styles.caloriesSection}>
          <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>CALORIES LEFT</Text>
          <View style={styles.calorieLine}>
            <Text style={[styles.calorieNumber, { color: theme.text }]}>{remaining.toLocaleString()}</Text>
            <Text style={[styles.unit, { color: theme.textSecondary }]}>kcal</Text>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: theme.backgroundElement }]}>
            <View style={[styles.progressFill, { backgroundColor: theme.text, width: `${Math.min((consumed / GOAL) * 100, 100)}%` }]} />
          </View>
          <View style={styles.calorieMeta}>
            <Text style={[styles.metaText, { color: theme.textSecondary }]}>{consumed.toLocaleString()} eaten</Text>
            <Text style={[styles.metaText, { color: theme.textSecondary }]}>{GOAL.toLocaleString()} goal</Text>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Macros</Text>
            <Text style={[styles.muted, { color: theme.textSecondary }]}>Today</Text>
          </View>
          <MacroRow label="Protein" amount={protein} goal={130} theme={theme} />
          <MacroRow label="Carbs" amount={carbs} goal={220} theme={theme} />
          <MacroRow label="Fat" amount={fat} goal={70} theme={theme} />
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Food log</Text>
            <Text style={[styles.muted, { color: theme.textSecondary }]}>{foods.length + 2} entries</Text>
          </View>
          <MealRow title="Breakfast" description="Greek yogurt · berries" calories={320} theme={theme} />
          <MealRow title="Lunch" description="Chicken grain bowl" calories={560} theme={theme} />
          {foods.map((food, index) => (
            <MealRow
              key={`${food.name}-${index}`}
              title="Snack"
              description={food.name}
              calories={food.calories}
              theme={theme}
            />
          ))}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showQuickAdd ? 'Close quick add' : 'Add food'}
          onPress={() => setShowQuickAdd((shown) => !shown)}
          style={({ pressed }) => [styles.addButton, { backgroundColor: theme.text }, pressed && styles.pressed]}>
          <Text style={[styles.addButtonText, { color: theme.background }]}>{showQuickAdd ? 'Close' : '+  Add food'}</Text>
        </Pressable>

        {showQuickAdd && (
          <View style={styles.quickAdd}>
            <Text style={[styles.quickAddTitle, { color: theme.textSecondary }]}>QUICK ADD</Text>
            {quickFoods.map((food) => (
              <Pressable
                accessibilityRole="button"
                key={food.name}
                onPress={() => addFood(food)}
                style={({ pressed }) => [styles.foodOption, { borderBottomColor: theme.backgroundElement }, pressed && styles.pressed]}>
                <Text style={[styles.foodName, { color: theme.text }]}>{food.name}</Text>
                <Text style={[styles.foodCalories, { color: theme.textSecondary }]}>{food.calories} kcal  +</Text>
              </Pressable>
            ))}
          </View>
        )}
        <View style={styles.bottomSpace} />
      </ScrollView>
    </SafeAreaView>
  );
}

function MacroRow({ label, amount, goal, theme }: { label: string; amount: number; goal: number; theme: ReturnType<typeof useTheme> }) {
  return (
    <View style={styles.macroRow}>
      <View style={styles.macroTopline}>
        <Text style={[styles.macroLabel, { color: theme.textSecondary }]}>{label}</Text>
        <Text style={[styles.macroValue, { color: theme.text }]}>{amount} <Text style={[styles.muted, { color: theme.textSecondary }]}>/ {goal} g</Text></Text>
      </View>
      <View style={[styles.macroTrack, { backgroundColor: theme.backgroundElement }]}>
        <View style={[styles.macroFill, { backgroundColor: theme.textSecondary, width: `${Math.min((amount / goal) * 100, 100)}%` }]} />
      </View>
    </View>
  );
}

function MealRow({ title, description, calories, theme }: { title: string; description: string; calories: number; theme: ReturnType<typeof useTheme> }) {
  return (
    <View style={[styles.mealRow, { borderTopColor: theme.backgroundElement }]}>
      <View style={styles.mealInfo}>
        <Text style={[styles.mealTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.mealDescription, { color: theme.textSecondary }]}>{description}</Text>
      </View>
      <Text style={[styles.mealCalories, { color: theme.text }]}>{calories} <Text style={[styles.muted, { color: theme.textSecondary }]}>kcal</Text></Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 42 },
  brand: { fontSize: 13, fontWeight: '800', letterSpacing: 2.2 },
  date: { fontSize: 11, letterSpacing: 1.1, marginTop: 8 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 13, fontWeight: '600' },
  caloriesSection: { marginBottom: 40 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 1.5 },
  calorieLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 8 },
  calorieNumber: { fontSize: 58, fontWeight: '600', letterSpacing: -3 },
  unit: { fontSize: 16 },
  progressTrack: { height: 5, borderRadius: 4, overflow: 'hidden', marginTop: 20 },
  progressFill: { height: '100%', borderRadius: 4 },
  calorieMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  metaText: { fontSize: 12 },
  section: { marginBottom: 34 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 18 },
  sectionTitle: { fontSize: 19, fontWeight: '600', letterSpacing: -0.4 },
  muted: { fontSize: 12, fontWeight: '400' },
  macroRow: { marginBottom: 16 },
  macroTopline: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  macroLabel: { fontSize: 14 },
  macroValue: { fontSize: 13, fontWeight: '600' },
  macroTrack: { height: 3, borderRadius: 2, overflow: 'hidden' },
  macroFill: { height: '100%', borderRadius: 2 },
  mealRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth },
  mealInfo: { gap: 5 },
  mealTitle: { fontSize: 14, fontWeight: '500' },
  mealDescription: { fontSize: 12 },
  mealCalories: { fontSize: 13, fontWeight: '500' },
  addButton: { minHeight: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  addButtonText: { fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.72 },
  quickAdd: { marginTop: 18, paddingHorizontal: 2 },
  quickAddTitle: { fontSize: 10, letterSpacing: 1.4, fontWeight: '600', marginBottom: 8 },
  foodOption: { minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  foodName: { fontSize: 14 },
  foodCalories: { fontSize: 12 },
  bottomSpace: { height: 24 },
});
