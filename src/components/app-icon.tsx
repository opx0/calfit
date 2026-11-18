import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';

import { palette } from '@/lib/theme';

const symbols = {
  today: { ios: 'calendar', android: 'calendar_today', web: 'calendar_today' },
  journal: { ios: 'book', android: 'menu_book', web: 'menu_book' },
  insights: { ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' },
  profile: { ios: 'person', android: 'person', web: 'person' },
  add: { ios: 'plus', android: 'add', web: 'add' },
  camera: { ios: 'camera', android: 'camera_alt', web: 'camera_alt' },
  photo: { ios: 'photo', android: 'photo_library', web: 'photo_library' },
  microphone: { ios: 'mic', android: 'mic', web: 'mic' },
  stop: { ios: 'stop', android: 'stop', web: 'stop' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  previous: { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
  next: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  minus: { ios: 'minus', android: 'remove', web: 'remove' },
  repeat: { ios: 'repeat', android: 'repeat', web: 'repeat' },
  trash: { ios: 'trash', android: 'delete', web: 'delete' },
} satisfies Record<string, { ios: SFSymbol; android: AndroidSymbol; web: AndroidSymbol }>;

export type AppIconProps = {
  name: keyof typeof symbols;
  size?: number;
  color?: string;
};

// The enclosing control supplies the accessible name; symbols never speak twice.
export function AppIcon({ name, size = 22, color = palette.forest }: AppIconProps) {
  return (
    <SymbolView
      name={symbols[name]}
      size={size}
      tintColor={color}
      type="monochrome"
      weight="regular"
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    />
  );
}
