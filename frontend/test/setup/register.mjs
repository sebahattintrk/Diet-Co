// frontend/test/setup/register.mjs
// Node'un yerleşik test koşucusu için modül kancaları:
//  - React Native / Expo / RevenueCat modüllerini test/mocks altındaki sahteleriyle değiştirir
//  - "@/..." yol takma adını ve uzantısız TS içe aktarmalarını çözer (TS, Node'un tip ayıklamasıyla çalışır)
//  - globalThis.__appGen arttırılınca src modülleri YENİDEN yüklenir (uygulamayı kapatıp açma simülasyonu);
//    AsyncStorage ve RevenueCat SDK önbelleği cihazdaki gibi kalıcıdır (globalThis'te tutulur).
import { registerHooks } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = path.join(ROOT, 'src');
const MOCKS = path.join(ROOT, 'test', 'mocks');

const MOCKED = {
  'react-native': 'react-native.mjs',
  '@react-native-async-storage/async-storage': 'async-storage.mjs',
  'react-native-purchases': 'purchases.mjs',
  i18next: 'i18next.mjs',
  '@/api/client': 'api-client.mjs',
  '@/services/pushNotifications': 'push.mjs',
};

globalThis.__DEV__ = false;
globalThis.__appGen = 0;

function withExt(p) {
  for (const ext of ['', '.ts', '.tsx', '/index.ts']) {
    const f = p + ext;
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  }
  return null;
}

const gen = (file) => `${pathToFileURL(file).href}?gen=${globalThis.__appGen}`;

registerHooks({
  resolve(specifier, context, next) {
    if (MOCKED[specifier]) return { url: gen(path.join(MOCKS, MOCKED[specifier])), shortCircuit: true };
    if (specifier.startsWith('@/')) {
      const f = withExt(path.join(SRC, specifier.slice(2)));
      if (f) return { url: gen(f), shortCircuit: true };
    }
    const parent = context.parentURL?.startsWith('file:') ? fileURLToPath(context.parentURL) : null;
    if (parent && parent.startsWith(SRC) && (specifier.startsWith('./') || specifier.startsWith('../'))) {
      const f = withExt(path.resolve(path.dirname(parent), specifier));
      if (f) return { url: gen(f), shortCircuit: true };
    }
    return next(specifier, context);
  },
});
