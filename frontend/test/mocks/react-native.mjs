// Test sahtesi: react-native
export const Platform = { OS: 'ios', select: (o) => o.ios ?? o.default };
export const NativeModules = {};
export const Linking = { openURL: async () => true };
export default { Platform, NativeModules, Linking };
