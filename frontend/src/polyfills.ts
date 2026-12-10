// frontend/src/polyfills.ts
// React Native 0.88 `StyleSheet.absoluteFillObject` sabitini kaldırdı; yalnızca `absoluteFill` kaldı.
// Ana Sayfa, Plan, Sohbet ve Gelişim ekranlarındaki arka plan katmanları bu sabiti kullandığı için
// gerçek cihazda `style={undefined}` oluyor ve gradyan arka planlar görünmüyordu.
// Bu dosya, index.ts'de App'ten ÖNCE içe aktarılarak eski API'yi geriye dönük uyumlu hale getirir.
import { StyleSheet } from 'react-native';

const sheet = StyleSheet as unknown as Record<string, unknown>;
if (!sheet.absoluteFillObject) {
  try {
    sheet.absoluteFillObject = {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    };
  } catch (_) {
    // Nesne dondurulmuşsa sessizce geç
  }
}

export {};
