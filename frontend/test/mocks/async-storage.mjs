// Test sahtesi: AsyncStorage. Veri globalThis'te tutulur → uygulama "yeniden açıldığında" korunur.
const store = (globalThis.__asyncStorage ??= new Map());
const AsyncStorage = {
  getItem: async (k) => (store.has(k) ? store.get(k) : null),
  setItem: async (k, v) => void store.set(k, String(v)),
  removeItem: async (k) => void store.delete(k),
  multiSet: async (pairs) => pairs.forEach(([k, v]) => store.set(k, String(v))),
  multiRemove: async (keys) => keys.forEach((k) => store.delete(k)),
  getAllKeys: async () => [...store.keys()],
  clear: async () => store.clear(),
};
export default AsyncStorage;
