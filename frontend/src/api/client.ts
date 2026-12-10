// frontend/src/api/client.ts
import axios, { AxiosError, AxiosRequestConfig, AxiosResponse } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from 'i18next';

// Tek doğruluk kaynağı: token anahtarı userStore ile AYNI olmalı.
// (Önceki sürümde client 'dietco_token', store 'fitintel_token' kullanıyordu →
//  Authorization başlığı hiç gönderilmiyordu.)
export const TOKEN_STORAGE_KEY = 'fitintel_token';
export const USER_STORAGE_KEY = 'fitintel_user';

const PROD_API_URL = 'https://diet-co.onrender.com';

export const API_BASE_URL: string =
  process.env.EXPO_PUBLIC_API_URL || (__DEV__ ? process.env.EXPO_PUBLIC_DEV_API_URL || PROD_API_URL : PROD_API_URL);

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Token önbelleği: her istekte AsyncStorage okumasını önler
let cachedToken: string | null | undefined = undefined;

export function setApiToken(token: string | null) {
  cachedToken = token;
}

export function clearApiTokenCache() {
  cachedToken = undefined;
}

export async function getApiToken(): Promise<string | null> {
  if (cachedToken === undefined) {
    cachedToken = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
  }
  return cachedToken ?? null;
}

api.interceptors.request.use(async (config) => {
  const token = await getApiToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Sunucu yanıtları (hata mesajları, AI çıktıları) seçili uygulama dilinde gelsin
  if (config.headers && !config.headers['Accept-Language']) {
    config.headers['Accept-Language'] = String(i18n.language || 'tr').startsWith('en') ? 'en' : 'tr';
  }
  return config;
});

// Oturum süresi dolarsa (401) store'un kayıtlı çıkış işleyicisi çağrılır.
type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;
let unauthorizedFiring = false;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  unauthorizedHandler = handler;
}

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<any>) => {
    const status = error?.response?.status;
    const data = error?.response?.data;

    // Sunucunun kullanıcı dostu mesajını err.message'a taşı (ekranlar err.message gösteriyor)
    if (data && typeof data.error === 'string' && data.error.trim()) {
      error.message = data.error;
    } else if (!error.response) {
      error.message = 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.';
    }

    const code = data?.code;
    const url = String(error?.config?.url || '');
    const isAuthCall = /\/api\/auth\/(login|google|apple|complete-|register\/|password\/)/.test(url);
    if (status === 401 && !isAuthCall && (code === 'TOKEN_INVALID' || code === 'AUTH_REQUIRED')) {
      if (unauthorizedHandler && !unauthorizedFiring) {
        unauthorizedFiring = true;
        try {
          unauthorizedHandler();
        } finally {
          setTimeout(() => {
            unauthorizedFiring = false;
          }, 2000);
        }
      }
    }
    return Promise.reject(error);
  }
);

// Eşzamanlı aynı GET isteklerini tek bir ağ çağrısında birleştirir
const inflightGets = new Map<string, Promise<any>>();
const rawGet = api.get.bind(api);

api.get = function <T = any, R = AxiosResponse<T>>(url: string, config?: AxiosRequestConfig): Promise<R> {
  const key = `${url}::${JSON.stringify(config?.params || {})}::${config?.headers?.['Accept-Language'] || ''}`;

  const existing = inflightGets.get(key);
  if (existing) {
    return existing as Promise<R>;
  }

  const req = rawGet<T, R>(url, config).finally(() => {
    inflightGets.delete(key);
  });

  inflightGets.set(key, req);
  return req;
} as typeof api.get;
