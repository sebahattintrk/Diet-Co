// frontend/src/utils/notifications.ts
// YEREL bildirim planlama — yalnızca YEDEK yol. Asıl bildirimleri sunucu push ile gönderir
// (services/pushNotifications.ts). Push token'ı alınamadığında (simülatör vb.) günün kalan
// bildirimleri sunucudan (Europe/Istanbul) alınıp cihazda planlanır.
// Bildirim gösterim davranışı (setNotificationHandler) services/pushNotifications.ts'de tanımlıdır.

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { fetchNotificationSchedule } from '@/api/queries';

let lastSyncDate: string | null = null;

export async function cancelLocalNotifications() {
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  lastSyncDate = null;
}

/**
 * Günün kalan bildirimlerini cihazda planlar. Aynı gün içinde tekrar çağrılırsa erken döner.
 * Dönen değer planlanan bildirim sayısıdır.
 */
export async function syncNotifications(userId: number, opts?: { force?: boolean }): Promise<number> {
  if (Platform.OS === 'web') return 0;

  const today = new Date().toISOString().slice(0, 10);
  if (!opts?.force && lastSyncDate === today) return 0;

  const perm = await Notifications.getPermissionsAsync();
  const granted = perm.granted || perm.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  if (!granted) return 0;

  let schedule;
  try {
    schedule = await fetchNotificationSchedule(userId);
  } catch (err) {
    if (__DEV__) console.warn('[notifications] schedule fetch failed', err);
    return 0;
  }

  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!schedule?.items?.length) {
    lastSyncDate = today;
    return 0;
  }

  const now = new Date();
  let scheduled = 0;
  for (const item of schedule.items) {
    const fireAt = new Date();
    fireAt.setHours(item.hour, item.minute, 0, 0);
    if (fireAt <= now) continue;
    try {
      await Notifications.scheduleNotificationAsync({
        content: { title: item.title, body: item.body, data: { tag: item.tag }, sound: true },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt },
      });
      scheduled++;
    } catch (err) {
      if (__DEV__) console.warn('[notifications] schedule failed for', item.tag, err);
    }
  }
  lastSyncDate = today;
  return scheduled;
}

export function invalidateNotificationSync() {
  lastSyncDate = null;
}
