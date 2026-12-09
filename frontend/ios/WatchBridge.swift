import Foundation
import WatchConnectivity
import React

@objc(WatchBridge)
class WatchBridge: RCTEventEmitter, WCSessionDelegate {
  private let appGroupID = "group.com.dietco.app"
  private var pendingPayload: [String: Any]? = nil
  private var hasListeners = false

  override init() {
    super.init()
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

  @objc func syncUserToWatch(
    _ userId: NSNumber,
    token: String,
    apiBaseUrl: String,
    language: String,
    waterTargetMl: NSNumber
  ) {
    let targetMl = waterTargetMl.intValue > 0 ? waterTargetMl.intValue : 2500
    let payload: [String: Any] = [
      "action": "syncUser",
      "userId": userId.intValue,
      "token": token,
      "apiBaseUrl": apiBaseUrl,
      "language": language,
      "waterTargetMl": targetMl
    ]

    if let sharedDefaults = UserDefaults(suiteName: appGroupID) {
      sharedDefaults.set(userId.intValue, forKey: "userId")
      sharedDefaults.set(token, forKey: "token")
      sharedDefaults.set(apiBaseUrl, forKey: "apiBaseUrl")
      sharedDefaults.set(language, forKey: "language")
      sharedDefaults.set(targetMl, forKey: "waterTargetMl")
    }

    if WCSession.default.activationState == .activated {
      sendPayloadNow(payload)
    } else {
      self.pendingPayload = payload
      WCSession.default.activate()
    }
  }

  @objc func syncLanguageToWatch(_ language: String) {
    let normalized = language.lowercased().hasPrefix("en") ? "en" : "tr"
    if let sharedDefaults = UserDefaults(suiteName: appGroupID) {
      sharedDefaults.set(normalized, forKey: "language")
    }

    let payload: [String: Any] = [
      "action": "refreshData",
      "language": normalized,
      "timestamp": Date().timeIntervalSince1970
    ]

    if WCSession.default.activationState == .activated {
      sendPayloadNow(payload)
    } else {
      self.pendingPayload = payload
      WCSession.default.activate()
    }
  }

  @objc func notifyWatchRefresh() {
    let payload: [String: Any] = [
      "action": "refreshData",
      "timestamp": Date().timeIntervalSince1970
    ]
    if WCSession.default.activationState == .activated {
      sendPayloadNow(payload)
    }
  }

  private func sendPayloadNow(_ payload: [String: Any]) {
    try? WCSession.default.updateApplicationContext(payload)
    WCSession.default.transferUserInfo(payload)
    if WCSession.default.isReachable {
      WCSession.default.sendMessage(payload, replyHandler: nil, errorHandler: nil)
    }
  }

  private func emitWatchUpdate(_ data: [String: Any]) {
    if hasListeners {
      sendEvent(withName: "WatchDataUpdated", body: data)
    }
  }

  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    emitWatchUpdate(message)
  }

  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    emitWatchUpdate(userInfo)
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    emitWatchUpdate(applicationContext)
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    if activationState == .activated, let payload = pendingPayload {
      sendPayloadNow(payload)
      self.pendingPayload = nil
    }
  }

  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) {
    WCSession.default.activate()
  }
}
