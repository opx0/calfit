import { DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Platform, View } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { palette } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {
  console.warn('Calfit could not hold the launch screen.');
});

const lightTheme = {
  ...DefaultTheme,
  dark: false,
  colors: {
    ...DefaultTheme.colors,
    primary: palette.forest,
    background: palette.canvas,
    card: palette.surface,
    text: palette.ink,
    border: palette.line,
    notification: palette.danger,
  },
};

export default function RootLayout() {
  return (
    <ThemeProvider value={lightTheme}>
      <View nativeID="calfit-root" style={{ flex: 1, backgroundColor: palette.canvas }} onLayout={() => SplashScreen.hide()}>
        {Platform.OS === 'web' && <style>{`
          #calfit-root :where(a, button, [role="button"], [role="tab"], input, textarea, select):focus-visible {
            outline: 2px solid ${palette.forest};
            outline-offset: 2px;
          }
          #calfit-root [role="tablist"] {
            padding-bottom: env(safe-area-inset-bottom, 0px);
          }
        `}</style>}
        <StatusBar style="dark" hidden={false} animated={false} />
        <AppTabs />
      </View>
    </ThemeProvider>
  );
}
