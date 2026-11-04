import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Render üzerindeki canlı API adresin
export const API_BASE_URL = 'https://diet-co.onrender.com';

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000, // Render Free plan uyku modundan uyanırken (cold start) ilk istek 30-40 sn sürebilir
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem('dietco_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});