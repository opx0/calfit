import { useEffect, useRef, useState, type ElementRef } from 'react';
import { AccessibilityInfo, Image, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import type { Meal, Profile } from '@/lib/food-log';
import { totals, type FoodItem, type MealDraft } from '@/lib/nutrition';
import { palette } from '@/lib/theme';

export function portionLabel(item: FoodItem) {
  return `${item.quantity.toLocaleString(undefined, { maximumFractionDigits: 20 })} × ${item.portion}`;
}

export function repeatMealDraft(meal: Meal): MealDraft {
  return { title: meal.title, items: meal.items.map((item) => ({ ...item })) };
}

export function configuredTarget(profile: Profile | null, key: 'calories' | 'protein' | 'carbs' | 'fat') {
  const value = profile?.[key];
  return profile?.onboarding_complete === 1 && typeof value === 'number' && Number.isFinite(value)
    && value >= 0 && (key !== 'calories' || value > 0) ? value : null;
}

type Props = {
  meal: Meal;
  onDelete: (id: number) => Promise<void>;
  onRepeat?: (meal: Meal) => void;
};

export function MealEntry({ meal, onDelete, onRepeat }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 390 || fontScale > 1.2;
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [focused, setFocused] = useState('');
  const pending = useRef(false);
  const wasConfirming = useRef(false);
  const cancelRef = useRef<ElementRef<typeof View>>(null);
  const deleteRef = useRef<ElementRef<typeof View>>(null);
  const sum = totals(meal.items);
  const time = new Date(meal.loggedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  useEffect(() => {
    if (confirming) {
      if (Platform.OS === 'web') cancelRef.current?.focus();
      else AccessibilityInfo.announceForAccessibility(`Delete ${meal.title}? Choose Cancel to keep it, or Confirm delete to remove it.`);
    } else if (wasConfirming.current && Platform.OS === 'web') deleteRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming, meal.title]);

  async function remove() {
    if (pending.current) return;
    pending.current = true;
    setDeleting(true);
    setError('');
    try {
      await onDelete(meal.id);
    } catch {
      const message = 'Could not delete this meal. It is still in your journal. Try again.';
      setError(message);
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(message);
    } finally {
      pending.current = false;
      setDeleting(false);
    }
  }

  function cancel() {
    setConfirming(false);
    setError('');
  }

  return <View style={styles.row}>
    <View style={[styles.entry, stacked && styles.stacked]}>
      <Text style={[styles.time, !stacked && styles.timeColumn]}>{time}</Text>
      <View style={[styles.content, stacked && styles.stackedContent]}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.title}>{meal.title}</Text>
          {meal.photoUri ? <Image source={{ uri: meal.photoUri }} style={styles.photo} alt={`Meal photo: ${meal.title}`} accessibilityLabel={`Meal photo: ${meal.title}`} /> : null}
        </View>
        {meal.items.map((item, index) => <Text key={index} style={styles.portion}>{item.name} · {portionLabel(item)}</Text>)}
        <View style={styles.nutrition}>
          <Text style={styles.estimate}>Estimated {sum.calories.toLocaleString()} kcal</Text>
          <Text style={styles.estimate}>{Math.round(sum.protein).toLocaleString()} g protein</Text>
        </View>
        <View style={styles.actions}>
          {onRepeat ? <Pressable accessibilityRole="button" accessibilityLabel={`Log again: ${meal.title}`} accessibilityHint="Opens editable review for today. Nothing is saved yet." disabled={deleting || confirming} accessibilityState={{ disabled: deleting || confirming }} onPress={() => onRepeat(meal)} onFocus={() => setFocused('repeat')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.action, pressed && styles.pressed, focused === 'repeat' && styles.focus, (deleting || confirming) && styles.disabled]}>
            <AppIcon name="repeat" size={20} color={deleting || confirming ? palette.disabledInk : palette.forest} />
            <Text style={[styles.actionText, (deleting || confirming) && styles.disabledText]}>Log again</Text>
          </Pressable> : null}
          <Pressable ref={deleteRef} accessibilityRole="button" accessibilityLabel={`Delete meal: ${meal.title}`} accessibilityHint="Asks for confirmation before deleting." disabled={confirming || deleting} accessibilityState={{ disabled: confirming || deleting, expanded: confirming }} onPress={() => setConfirming(true)} onFocus={() => setFocused('delete')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.action, pressed && styles.pressed, focused === 'delete' && styles.focus, (confirming || deleting) && styles.disabled]}>
            <AppIcon name="trash" size={20} color={confirming || deleting ? palette.disabledInk : palette.danger} />
            <Text style={[styles.actionText, styles.danger, (confirming || deleting) && styles.disabledText]}>Delete meal</Text>
          </Pressable>
        </View>
        {confirming ? <View style={styles.confirmation}>
          <Text style={styles.confirmText}>Delete “{meal.title}”? This cannot be undone. Original library photos and food memory are kept.</Text>
          <View style={styles.actions}>
            <Pressable ref={cancelRef} accessibilityRole="button" disabled={deleting} accessibilityState={{ disabled: deleting }} onPress={cancel} onFocus={() => setFocused('cancel')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.action, styles.outlined, pressed && styles.pressed, focused === 'cancel' && styles.focus, deleting && styles.disabled]}><Text style={[styles.actionText, deleting && styles.disabledText]}>Cancel</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Confirm delete: ${meal.title}`} disabled={deleting} accessibilityState={{ disabled: deleting, busy: deleting }} onPress={() => void remove()} onFocus={() => setFocused('confirm')} onBlur={() => setFocused('')} style={({ pressed }) => [styles.action, styles.outlined, pressed && styles.pressed, focused === 'confirm' && styles.focus, deleting && styles.disabled]}><Text style={[styles.actionText, styles.danger, deleting && styles.disabledText]}>{deleting ? 'Deleting…' : 'Confirm delete'}</Text></Pressable>
          </View>
        </View> : null}
        <Text accessibilityLiveRegion="polite" style={[styles.error, !error && styles.noMessage]}>{error}</Text>
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  row: { borderBottomWidth: 1, borderBottomColor: palette.line, paddingVertical: 16 },
  entry: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' }, stacked: { flexDirection: 'column', gap: 8 },
  time: { color: palette.muted, fontSize: 13, lineHeight: 18 }, timeColumn: { width: 52, paddingTop: 3 },
  content: { flex: 1, minWidth: 0, alignSelf: 'stretch' }, stackedContent: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' }, heading: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 8 },
  title: { flex: 1, minWidth: 0, color: palette.ink, fontSize: 18, lineHeight: 24, fontWeight: '600' },
  photo: { width: 56, height: 56, borderRadius: 12 },
  portion: { color: palette.muted, fontSize: 16, lineHeight: 23, marginBottom: 4 },
  nutrition: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4, marginTop: 8 },
  estimate: { color: palette.ink, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  action: { minWidth: 48, minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12 },
  actionText: { color: palette.forest, fontSize: 15, lineHeight: 20, fontWeight: '600', flexShrink: 1 },
  outlined: { borderWidth: 1, borderColor: palette.edge },
  pressed: { backgroundColor: palette.sage }, focus: { outlineWidth: 2, outlineColor: palette.forest, outlineOffset: 2, outlineStyle: 'solid' },
  disabled: { backgroundColor: palette.disabled }, disabledText: { color: palette.disabledInk }, danger: { color: palette.danger },
  confirmation: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: palette.line },
  confirmText: { color: palette.ink, fontSize: 16, lineHeight: 23 },
  error: { color: palette.danger, fontSize: 13, lineHeight: 18 }, noMessage: { height: 0 },
});
