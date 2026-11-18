import { Tabs } from 'expo-router';
import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { palette } from '@/lib/theme';

const destinations = [
  { route: 'index', title: 'Today', ios: 'calendar', selected: 'calendar', material: 'calendar_today' },
  { route: 'journal', title: 'Journal', ios: 'book.closed', selected: 'book.closed.fill', material: 'menu_book' },
  { route: 'insights', title: 'Insights', ios: 'chart.bar', selected: 'chart.bar.fill', material: 'bar_chart' },
  { route: 'profile', title: 'Profile', ios: 'person', selected: 'person.fill', material: 'person' },
] satisfies { route: string; title: string; ios: SFSymbol; selected: SFSymbol; material: AndroidSymbol }[];

export default function AppTabs() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const gutter = width >= 390 ? 24 : 20;

  return (
    <Tabs screenOptions={{
      headerShown: false,
      animation: 'none',
      sceneStyle: { backgroundColor: palette.canvas },
      // The navigator owns the real bottom inset; don't add a second one here.
      tabBarStyle: [styles.bar, {
        paddingHorizontal: Math.max(gutter, (width - 520) / 2, insets.left, insets.right),
      }],
      tabBarItemStyle: styles.item,
      tabBarIconStyle: styles.icon,
      tabBarLabelPosition: 'below-icon',
      tabBarAllowFontScaling: true,
      tabBarActiveTintColor: palette.forest,
      tabBarInactiveTintColor: palette.muted,
      tabBarHideOnKeyboard: true,
      tabBarVisibilityAnimationConfig: {
        show: { animation: 'timing', config: { duration: 0 } },
        hide: { animation: 'timing', config: { duration: 0 } },
      },
      tabBarLabelStyle: styles.label,
    }}>
      {destinations.map(({ route, title, ios, selected, material }) => (
        <Tabs.Screen key={route} name={route} options={{
          title,
          tabBarAccessibilityLabel: title,
          tabBarIcon: ({ focused, color }) => (
            <SymbolView
              name={{ ios: focused ? selected : ios, android: material, web: material }}
              size={24}
              tintColor={color}
              type="monochrome"
              weight="regular"
              accessible={false}
              aria-hidden
              importantForAccessibility="no-hide-descendants"
              pointerEvents="none"
            />
          ),
        }} />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: palette.surface,
    borderTopColor: palette.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    elevation: 0,
    shadowOpacity: 0,
    height: 'auto',
  },
  item: { flex: 1, minWidth: 48, minHeight: 56, paddingVertical: 4 },
  icon: { width: 24, height: 26 },
  label: { fontSize: 12, lineHeight: 16, textAlign: 'center', marginTop: 2 },
});
