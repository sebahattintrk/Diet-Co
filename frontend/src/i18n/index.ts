import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';

import { tr } from './tr';
import { en } from './en';

export type AppLanguage = 'tr' | 'en';
export const LANGUAGE_STORAGE_KEY = '@dietco_app_language';

const deviceLanguage = Localization.getLocales()?.[0]?.languageCode;
const initialLang: AppLanguage = deviceLanguage === 'tr' ? 'tr' : 'en';

i18n.use(initReactI18next).init({
  compatibilityJSON: 'v4',
  resources: {
    tr: { translation: tr },
    en: { translation: en },
  },
  lng: initialLang,
  fallbackLng: 'tr',
  interpolation: {
    escapeValue: false,
  },
});

function syncLanguageToWatch(lang: AppLanguage) {
  if (Platform.OS !== 'ios') return;
  try {
    NativeModules.WatchBridge?.syncLanguageToWatch?.(lang);
  } catch (_) {}
}

// Uygulama açılışında kayıtlı dili geri yükler (App.tsx çağırır).
export async function hydrateAppLanguage(): Promise<AppLanguage> {
  try {
    const saved = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'tr' || saved === 'en') {
      if (i18n.language !== saved) await i18n.changeLanguage(saved);
      return saved;
    }
  } catch (_) {}
  return (String(i18n.language).startsWith('en') ? 'en' : 'tr') as AppLanguage;
}

// Dil her değiştiğinde (Profil, Sohbet, Giriş veya Ana Sayfa) Apple Watch da güncellenir.
export async function changeAppLanguage(lang: AppLanguage): Promise<void> {
  await i18n.changeLanguage(lang);
  try {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch (_) {}
  syncLanguageToWatch(lang);
}

export default i18n;
