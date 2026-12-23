import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

export type HapticStyle = 'light' | 'medium' | 'selection' | 'success';

/** Cross-platform native tactile feedback (iOS Taptic Engine + Android haptics). */
export function tapHaptic(enabled = true, style: HapticStyle = 'light') {
  if (!enabled || Platform.OS === 'web') return;
  try {
    if (style === 'selection') {
      void Haptics.selectionAsync().catch(() => {});
    } else if (style === 'medium') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    } else if (style === 'success') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  } catch {
    // Device does not expose haptic feedback hardware.
  }
}
