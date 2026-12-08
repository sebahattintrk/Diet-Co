// frontend/src/api/client.ts
import axios, { AxiosRequestConfig, AxiosResponse } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (__DEV__ ? 'http://192.168.1.101:5001' : 'https://diet-co.onrender.com');

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Token önbelleği: her istekte AsyncStorage disk okuması gecikmesini önler
let cachedToken: string | null | undefined = undefined;

api.interceptors.request.use(async (config) => {
  if (cachedToken === undefined) {
    cachedToken = await AsyncStorage.getItem('dietco_token');
  }
  if (cachedToken && config.headers) {
    config.headers.Authorization = `Bearer ${cachedToken}`;
  }
  return config;
});

export function clearApiTokenCache() {
  cachedToken = undefined;
}

// Eşzamanlı aynı GET isteklerini tek bir ağ çağrısında birleştirir
const inflightGets = new Map<string, Promise<any>>();
const rawGet = api.get.bind(api);

api.get = function <T = any, R = AxiosResponse<T>>(
  url: string,
  config?: AxiosRequestConfig
): Promise<R> {
  const key = `${url}::${JSON.stringify(config?.params || {})}::${
    config?.headers?.['Accept-Language'] || ''
  }`;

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