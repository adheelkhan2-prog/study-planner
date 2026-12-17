import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces/600SemiBold';
import { Fraunces_700Bold } from '@expo-google-fonts/fraunces/700Bold';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { useFonts } from 'expo-font';
import { Redirect, Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, useColorScheme, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { setupNotifications, syncReminders } from '../notifications';
import { StoreProvider, useStore } from '../store';
import { applyScheme, color } from '../theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function useScheme() {
  const { state } = useStore();
  const phone = useColorScheme();
  return state.theme === 'system' ? (phone === 'light' ? 'light' : 'dark') : state.theme;
}

/** Rebuild the reminder schedule whenever the data it depends on changes. */
function Reminders() {
  const { state, ready } = useStore();
  const asked = useRef(false);
  useEffect(() => {
    if (!ready || !state.onboarded || asked.current) return;
    asked.current = true;
    setupNotifications().catch(() => {});
  }, [ready, state.onboarded]);
  const d = state.data;
  const key = JSON.stringify([d.exams, d.tasks, d.classes, d.plan, d.prefs.notify, d.prefs.dailyTime]);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => syncReminders(d).catch(() => {}), 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key]);
  return null;
}

function Gate() {
  const { ready, state } = useStore();
  const scheme = useScheme();
  const path = usePathname();
  const [fonts, fontError] = useFonts({
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const loaded = ready && (fonts || !!fontError);
  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => {});
  }, [loaded]);
  applyScheme(scheme);
  if (!loaded)
    return (
      <View style={{ flex: 1, backgroundColor: color.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={color.accent} />
      </View>
    );
  const needsOnboarding = !state.onboarded && !path.startsWith('/onboarding') && !path.startsWith('/account') && !path.startsWith('/privacy');
  return (
    // Re-mount on a theme change so every themed style rebuilds.
    <View key={scheme} style={{ flex: 1, backgroundColor: color.bg }}>
      <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
      <Reminders />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg }, animation: 'slide_from_right' }} />
      {needsOnboarding ? <Redirect href="/onboarding" /> : null}
    </View>
  );
}

/** In a wide browser window (the web demo) the app sits in a phone-sized frame. */
function Frame({ children }: { children: React.ReactNode }) {
  const { width, height } = useWindowDimensions();
  if (Platform.OS !== 'web' || width < 640) return <>{children}</>;
  const h = Math.min(height - 40, 880);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#07080c' }}>
      <View style={{ height: h, width: Math.round(h * 0.47), borderRadius: 40, borderWidth: 8, borderColor: '#23252e', overflow: 'hidden' }}>{children}</View>
    </View>
  );
}

if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const css = document.createElement('style');
  css.textContent = '* { scrollbar-width: none; } *::-webkit-scrollbar { display: none; }';
  document.head.appendChild(css);
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <Frame>
        <StoreProvider>
          <Gate />
        </StoreProvider>
      </Frame>
    </SafeAreaProvider>
  );
}
