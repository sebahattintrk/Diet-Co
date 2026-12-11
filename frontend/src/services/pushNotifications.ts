// frontend/src/services/pushNotifications.ts
// Push bildirimlerinin TEK yönetim noktası.
//
//  - Bildirim izni oturum açıldığında istenir.
//  - Expo push token'ı EAS projectId ile alınır ve POST /api/notifications/register-token'a kaydedilir.
//    Her ön plana dönüşte (en fazla saatte bir) ve token değiştiğinde yeniden kaydedilir.
//  - Bildirimleri sunucu (Europe/Istanbul zamanlayıcısı) gönderir. Push kullanılamazsa
//    (simülatör, token alınamadı) günün bildirimleri cihazda yerel olarak planlanır (yedek).
//  - Çıkışta token bu hesaptan kaldırılır.
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Linking, Platform } from 'react-native';
import { api } from '@/api/client';
import { syncNotifications, cancelLocalNotifications } from '@/utils/notifications';

const TOKEN_KEY = '@dietco_push_token';
const REGISTERED_AT_KEY = '@dietco_push_registered_at';
const REREGISTER_EVERY_MS = 60 * 60 * 1000;

// Ön planda da banner + ses + rozet (tek handler; uygulamanın başka yerinde tanımlanmaz)
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export type PushRegistration =
  | { status: 'registered'; token: string }
  | { status: 'denied' }
  | { status: 'unavailable'; reason: string };

function getProjectId(): string | undefined {
  return (
    (Constants.expoConfig as any)?.extra?.eas?.projectId ||
    (Constants as any)?.easConfig?.projectId ||
    undefined
  );
}

async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'DietCo',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 120, 200],
    lightColor: '#059669',
  });
}

export async function getPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'> {
  const p = await Notifications.getPermissionsAsync();
  if (p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return 'granted';
  return p.canAskAgain === false || p.status === 'denied' ? 'denied' : 'undetermined';
}

async function ensurePermission(prompt: boolean): Promise<boolean> {
  const status = await getPermissionStatus();
  if (status === 'granted') return true;
  if (!prompt || status === 'denied') return false;
  const req = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });
  return req.granted || req.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

async function postToken(token: string) {
  await api.post('/api/notifications/register-token', {
    token,
    platform: Platform.OS,
    appVersion: Constants.expoConfig?.version || null,
    deviceName: Constants.deviceName || null,
  });
  await AsyncStorage.multiSet([
    [TOKEN_KEY, token],
    [REGISTERED_AT_KEY, String(Date.now())],
  ]);
}

/**
 * İzni (gerekirse) ister, Expo push token'ını alır ve sunucuya kaydeder.
 * Push kullanılamazsa günün bildirimlerini cihazda yerel olarak planlar.
 */
export async function registerForPush(userId: number, opts: { prompt?: boolean; force?: boolean } = {}): Promise<PushRegistration> {
  if (Platform.OS === 'web') return { status: 'unavailable', reason: 'web' };
  try {
    await ensureAndroidChannel();
    const granted = await ensurePermission(opts.prompt !== false);
    if (!granted) return { status: 'denied' };

    if (!opts.force) {
      const [[, savedToken], [, at]] = await AsyncStorage.multiGet([TOKEN_KEY, REGISTERED_AT_KEY]);
      if (savedToken && at && Date.now() - Number(at) < REREGISTER_EVERY_MS) {
        return { status: 'registered', token: savedToken };
      }
    }

    const projectId = getProjectId();
    if (!projectId) throw new Error('EAS projectId bulunamadı (app.json → extra.eas.projectId).');
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await postToken(token);
    // Sunucu push gönderiyor → aynı bildirimlerin yerel kopyaları çift gelmesin
    await cancelLocalNotifications();
    return { status: 'registered', token };
  } catch (err: any) {
    console.log('[push] kayıt başarısız, yerel planlamaya geçiliyor:', err?.message || err);
    await syncNotifications(userId).catch(() => 0);
    return { status: 'unavailable', reason: err?.message || 'unknown' };
  }
}

/** Çıkışta: token'ı bu hesaptan kaldır, yerel bildirimleri temizle. Oturum token'ı silinmeden ÖNCE çağrılmalı. */
export async function unregisterPush(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (token) await api.delete('/api/notifications/register-token', { data: { token } }).catch(() => {});
    await AsyncStorage.multiRemove([TOKEN_KEY, REGISTERED_AT_KEY]);
    await cancelLocalNotifications();
    await Notifications.setBadgeCountAsync(0).catch(() => {});
  } catch (_) {}
}

/**
 * Oturum açıkken push yaşam döngüsü: ilk kayıt (izin istenir), ön plana dönüşte yenileme,
 * token değişiminde yeniden kayıt, rozet temizliği. Dönen fonksiyon dinleyicileri kaldırır.
 */
export function startPushLifecycle(userId: number): () => void {
  registerForPush(userId, { prompt: true });
  Notifications.setBadgeCountAsync(0).catch(() => {});

  const appStateSub = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    Notifications.setBadgeCountAsync(0).catch(() => {});
    registerForPush(userId, { prompt: false });
  });
  const tokenSub = Notifications.addPushTokenListener(() => {
    registerForPush(userId, { prompt: false, force: true });
  });
  return () => {
    appStateSub.remove();
    tokenSub.remove();
  };
}

/** Sunucudan kendi cihazlarına test bildirimi ister. */
export async function sendTestPush(userId: number): Promise<{ ok: boolean; message?: string; code?: string }> {
  const reg = await registerForPush(userId, { prompt: true, force: true });
  if (reg.status === 'denied') return { ok: false, code: 'PERMISSION_DENIED' };
  if (reg.status === 'unavailable') return { ok: false, code: 'PUSH_UNAVAILABLE', message: reg.reason };
  try {
    const res = await api.post('/api/notifications/test', {});
    return { ok: Boolean(res.data?.ok) };
  } catch (err: any) {
    const data = err?.response?.data;
    return { ok: false, code: data?.code || 'PUSH_FAILED', message: data?.error || err?.message };
  }
}

export function openNotificationSettings() {
  Linking.openSettings().catch(() => {});
}
