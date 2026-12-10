import Foundation
import WatchConnectivity
import React

/// iPhone ↔ Apple Watch köprüsü.
/// - Her applicationContext, en güncel oturum bilgisini (userId, token, apiBaseUrl, dil, su hedefi)
///   İÇERİR. Böylece saat uygulaması kapalıyken gönderilen "refreshData" bağlamı,
///   daha önceki "syncUser" bağlamının üzerine yazsa bile saat oturum bilgisini kaybetmez.
/// - Giriş/çıkış (syncUser) ayrıca transferUserInfo ile kuyruğa alınır (garantili teslim);
///   yenileme sinyalleri kuyruğu şişirmemek için yalnızca context + (erişilebilirse) message ile gider.
/// - Çıkışta userId=0 ve boş token gönderilir; saat ekranı temizlenir.
@objc(WatchBridge)
class WatchBridge: RCTEventEmitter, WCSessionDelegate {
  private let appGroupID = "group.com.dietco.app"
  private let queue = DispatchQueue(label: "com.dietco.watchbridge")
  private var pendingContext: [String: Any]? = nil
  private var pendingUserInfo: [String: Any]? = nil
  private var hasListeners = false

  // Son bilinen oturum (her bağlama eklenir)
  private var credentials: [String: Any] = [
    "userId": 0,
    "token": "",
    "apiBaseUrl": "https://diet-co.onrender.com",
    "language": "tr",
    "waterTargetMl": 2500,
  ]

  override init() {
    super.init()
    restoreCredentials()
    if WCSession.isSupported() {
      WCSession.default.delegate = self
      WCSession.default.activate()
    }
  }

  @objc override static func requiresMainQueueSetup() -> Bool {
    return false
  }

  override func supportedEvents() -> [String]! {
    return ["WatchDataUpdated"]
  }

  override func startObserving() {
    hasListeners = true
  }

  override func stopObserving() {
    hasListeners = false
  }

  // MARK: - JS API (WatchBridge.m ile birebir aynı imzalar)

  @objc func syncUserToWatch(
    _ userId: NSNumber,
    token: String,
    apiBaseUrl: String,
    language: String,
    waterTargetMl: NSNumber
  ) {
    queue.async {
      let targetMl = waterTargetMl.intValue > 0 ? waterTargetMl.intValue : 2500
      let normalizedLang = language.lowercased().hasPrefix("en") ? "en" : "tr"
      self.credentials = [
        "userId": userId.intValue,
        "token": userId.intValue > 0 ? token : "",
        "apiBaseUrl": apiBaseUrl.isEmpty ? "https://diet-co.onrender.com" : apiBaseUrl,
        "language": normalizedLang,
        "waterTargetMl": targetMl,
      ]
      self.persistCredentials()

      var payload = self.credentials
      payload["action"] = "syncUser"
      payload["timestamp"] = Date().timeIntervalSince1970
      self.deliver(payload, guaranteed: true)
    }
  }

  @objc func syncLanguageToWatch(_ language: String) {
    queue.async {
      let normalized = language.lowercased().hasPrefix("en") ? "en" : "tr"
      self.credentials["language"] = normalized
      self.persistCredentials()

      var payload = self.credentials
      payload["action"] = "refreshData"
      payload["timestamp"] = Date().timeIntervalSince1970
      self.deliver(payload, guaranteed: false)
    }
  }

  @objc func notifyWatchRefresh() {
    queue.async {
      var payload = self.credentials
      payload["action"] = "refreshData"
      payload["timestamp"] = Date().timeIntervalSince1970
      self.deliver(payload, guaranteed: false)
    }
  }

  // MARK: - Teslimat

  private func deliver(_ payload: [String: Any], guaranteed: Bool) {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default

    guard session.activationState == .activated else {
      pendingContext = payload
      if guaranteed { pendingUserInfo = payload }
      session.activate()
      return
    }

    // Saat eşleşmemiş veya DietCo saat uygulaması kurulu değilse kuyruğa yazma
    guard session.isPaired, session.isWatchAppInstalled else {
      pendingContext = payload
      if guaranteed { pendingUserInfo = payload }
      return
    }

    do {
      try session.updateApplicationContext(payload)
    } catch {
      NSLog("[WatchBridge] updateApplicationContext hatası: \(error.localizedDescription)")
    }

    if guaranteed {
      // Eski, henüz teslim edilmemiş oturum aktarımlarını iptal et (yalnızca en sonuncusu gitsin)
      for transfer in session.outstandingUserInfoTransfers where (transfer.userInfo["action"] as? String) == "syncUser" {
        transfer.cancel()
      }
      session.transferUserInfo(payload)
    }

    if session.isReachable {
      session.sendMessage(payload, replyHandler: nil, errorHandler: { error in
        NSLog("[WatchBridge] sendMessage hatası: \(error.localizedDescription)")
      })
    }
  }

  private func flushPending() {
    queue.async {
      if let ui = self.pendingUserInfo {
        self.pendingUserInfo = nil
        self.pendingContext = nil
        self.deliver(ui, guaranteed: true)
      } else if let ctx = self.pendingContext {
        self.pendingContext = nil
        self.deliver(ctx, guaranteed: false)
      }
    }
  }

  // MARK: - Kalıcılık (iPhone tarafı; uygulama yeniden açıldığında son oturum bilinir)

  private func persistCredentials() {
    guard let defaults = UserDefaults(suiteName: appGroupID) else { return }
    defaults.set(credentials["userId"], forKey: "userId")
    defaults.set(credentials["token"], forKey: "token")
    defaults.set(credentials["apiBaseUrl"], forKey: "apiBaseUrl")
    defaults.set(credentials["language"], forKey: "language")
    defaults.set(credentials["waterTargetMl"], forKey: "waterTargetMl")
  }

  private func restoreCredentials() {
    guard let defaults = UserDefaults(suiteName: appGroupID) else { return }
    let uid = defaults.integer(forKey: "userId")
    if uid > 0 {
      credentials["userId"] = uid
      credentials["token"] = defaults.string(forKey: "token") ?? ""
    }
    if let url = defaults.string(forKey: "apiBaseUrl"), !url.isEmpty {
      credentials["apiBaseUrl"] = url
    }
    if let lang = defaults.string(forKey: "language"), !lang.isEmpty {
      credentials["language"] = lang
    }
    let water = defaults.integer(forKey: "waterTargetMl")
    if water > 0 {
      credentials["waterTargetMl"] = water
    }
  }

  // MARK: - Saatten gelen olaylar → JS (HomeScreen / ProgressScreen / ChatScreen dinler)

  private func emitWatchUpdate(_ data: [String: Any]) {
    guard hasListeners else { return }
    DispatchQueue.main.async {
      self.sendEvent(withName: "WatchDataUpdated", body: data)
    }
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    emitWatchUpdate(message)
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    emitWatchUpdate(message)
    replyHandler(["ok": true])
  }

  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    emitWatchUpdate(userInfo)
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    emitWatchUpdate(applicationContext)
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    if let error = error {
      NSLog("[WatchBridge] WCSession aktivasyon hatası: \(error.localizedDescription)")
    }
    if activationState == .activated {
      flushPending()
    }
  }

  // Saat uygulaması sonradan kurulursa / eşleşme değişirse son oturumu tekrar gönder
  func sessionWatchStateDidChange(_ session: WCSession) {
    guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return }
    queue.async {
      var payload = self.credentials
      payload["action"] = "syncUser"
      payload["timestamp"] = Date().timeIntervalSince1970
      self.deliver(payload, guaranteed: true)
    }
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    if session.isReachable {
      flushPending()
    }
  }

  func sessionDidBecomeInactive(_ session: WCSession) {}

  func sessionDidDeactivate(_ session: WCSession) {
    // Kullanıcı başka bir Apple Watch'a geçtiğinde yeniden etkinleştir
    WCSession.default.activate()
  }
}
