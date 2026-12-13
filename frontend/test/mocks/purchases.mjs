// Test sahtesi: react-native-purchases (RevenueCat SDK).
// Satın almalar backend harness'ındaki sahte RevenueCat'e (globalThis.__rc) yazılır; SDK'nın gördüğü
// CustomerInfo satın alma anında güncellenir (REST API'nin gecikmesi ayrıca simüle edilebilir).
// Cihaz durumu (önbellekteki App User ID, sayaçlar) uygulama yeniden açılınca korunur.
const device = (globalThis.__rcDevice ??= {
  cachedAppUserId: null,
  configureCalls: [],
  restoreCalls: 0,
  syncCalls: 0,
  logInCalls: 0,
});

let current = null;
const listeners = new Set();
const rc = () => {
  if (!globalThis.__rc) throw new Error('globalThis.__rc (sahte RevenueCat) tanımlı değil');
  return globalThis.__rc;
};
const info = () => rc().customerInfo(current);
const emit = () => listeners.forEach((l) => l(info()));

export const LOG_LEVEL = { DEBUG: 'DEBUG', INFO: 'INFO' };
// Yalnızca tip olarak kullanılan içe aktarmalar (Node tip ayıklaması bunları silmez)
export const CustomerInfo = undefined;
export const PurchasesOfferings = undefined;
export const PurchasesPackage = undefined;

const pkg = (id) => ({ identifier: id, product: { identifier: id, priceString: '₺1' } });

const Purchases = {
  setLogLevel() {},
  configure({ appUserID } = {}) {
    device.configureCalls.push(appUserID ?? null);
    current = appUserID || device.cachedAppUserId || `$RCAnonymousID:${Math.random().toString(16).slice(2)}`;
    device.cachedAppUserId = current;
  },
  async getAppUserID() {
    return current;
  },
  async isAnonymous() {
    return String(current).startsWith('$RCAnonymousID');
  },
  async logIn(id) {
    device.logInCalls++;
    current = String(id);
    device.cachedAppUserId = current;
    return { customerInfo: info(), created: false };
  },
  async logOut() {
    current = `$RCAnonymousID:${Math.random().toString(16).slice(2)}`;
    device.cachedAppUserId = current;
    return info();
  },
  async getCustomerInfo() {
    return info();
  },
  async invalidateCustomerInfoCache() {},
  async syncPurchases() {
    device.syncCalls++;
  },
  async restorePurchases() {
    device.restoreCalls++;
    return info();
  },
  async getOfferings() {
    const available = [pkg('dietco_plus_monthly'), pkg('dietco_pro_monthly')];
    return { current: { availablePackages: available }, all: {} };
  },
  async purchasePackage(p) {
    rc().purchase(current, p.product.identifier);
    const customerInfo = info();
    emit();
    return { customerInfo, productIdentifier: p.product.identifier };
  },
  addCustomerInfoUpdateListener(l) {
    listeners.add(l);
  },
  removeCustomerInfoUpdateListener(l) {
    listeners.delete(l);
  },
  async showManageSubscriptions() {},
  async presentCodeRedemptionSheet() {},
};

export default Purchases;
