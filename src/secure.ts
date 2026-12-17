// The sign-in token is a secret: on phones it lives in the OS keystore (Android Keystore / iOS
// Keychain, encrypted) via expo-secure-store, never in plain AsyncStorage. The web build has no
// keystore and uses sessionStorage (cleared when the tab closes).
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'study-planner.token';

export async function saveToken(token: string | null) {
  if (Platform.OS === 'web') {
    try {
      if (token) sessionStorage.setItem(KEY, token);
      else sessionStorage.removeItem(KEY);
    } catch {}
    return;
  }
  if (token) await SecureStore.setItemAsync(KEY, token, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  else await SecureStore.deleteItemAsync(KEY);
}

export async function loadToken(): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return sessionStorage.getItem(KEY);
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(KEY);
}
