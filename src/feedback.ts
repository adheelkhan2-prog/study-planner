import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

// Haptics are a no-op on web.
const on = Platform.OS !== 'web';
export const haptic = {
  tap: () => on && Haptics.selectionAsync().catch(() => {}),
  done: () => on && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  warn: () => on && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}),
  heavy: () => on && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {}),
};
