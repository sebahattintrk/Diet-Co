import Foundation
import Observation
import WatchConnectivity
import SwiftUI
import WatchKit

struct LoggedFoodItem: Identifiable {
  let id: Int
  let food_name: String
  let calories: Int
  let protein_g: Double
  let time: String?
}

@MainActor
@Observable
class WatchSessionManager: NSObject, WCSessionDelegate {
  var userId: Int = 0
  var token: String = ""
  var apiBaseUrl: String = "https://diet-co.onrender.com"
  var language: String = "tr"

  var totalCalories: Int = 0
  var calorieTarget: Int = 2200
  var totalProtein: Double = 0
  var proteinTarget: Double = 140
  var todayMeals: [LoggedFoodItem] = []

  var waterMl: Int = 0
  var waterTargetMl: Int = 2500

  var isLoading: Bool = false
  var isSendingMeal: Bool = false
  var statusBanner: String? = nil

  private let appGroupID = "group.com.dietco.app"
  private var lastAppliedTimestamp: Double = 0

  var isEnglish: Bool {
    language.lowercased().hasPrefix("en")
  }

  private var defaults: UserDefaults {
    UserDefaults(suiteName: appGroupID) ?? UserDefaults.standard
  }

  override init() {
    super.init()
    loadSavedCredentials()
    if WCSession.isSupported() {
      WCSession.default.delegate = self
      WCSession.default.activate()
    }
  }

  private func loadSavedCredentials() {
    let savedId = defaults.integer(forKey: "userId")
    let savedToken = defaults.string(forKey: "token") ?? ""
    if savedId > 0 && !savedToken.isEmpty {
      self.userId = savedId
      self.token = savedToken
    }
    if let url = defaults.string(forKey: "apiBaseUrl"), !url.isEmpty {
      self.apiBaseUrl = url
    }
    self.language = defaults.string(forKey: "language") ?? "tr"
    let savedWaterTarget = defaults.integer(forKey: "waterTargetMl")
    if savedWaterTarget > 0 {
      self.waterTargetMl = savedWaterTarget
    }
  }

  private func clearSession() {
    userId = 0
    token = ""
    totalCalories = 0
    totalProtein = 0
    todayMeals = []
    waterMl = 0
    statusBanner = nil
    defaults.set(0, forKey: "userId")
    defaults.set("", forKey: "token")
  }

  func setLanguage(_ newLang: String) async {
    let normalized = newLang.lowercased().hasPrefix("en") ? "en" : "tr"
    guard normalized != self.language else { return }
    self.language = normalized
    self.statusBanner = nil
    defaults.set(normalized, forKey: "language")

    WKInterfaceDevice.current().play(.click)
    notifyPhoneDidUpdate(type: "language")
    await refreshDailyData()
  }

  private func computeWaterTargetMl(weightKg: Double, goal: String?) -> Int {
    let w = weightKg > 0 ? weightKg : 75.0
    var base = (w * 35.0) / 1000.0
    if goal == "weight_gain" || goal == "muscle_gain" {
      base += 0.5
    } else if goal == "fat_loss" {
      base += 0.3
    }
    let liters = (base * 10.0).rounded() / 10.0
    return Int((liters * 1000.0).rounded())
  }

  private func intValue(_ value: Any?) -> Int? {
    if let n = value as? NSNumber { return n.intValue }
    if let i = value as? Int { return i }
    if let s = value as? String { return Int(s) }
    return nil
  }

  /// iPhone'dan gelen her bağlam (context / userInfo / message) tam oturum bilgisini taşır.
  private func applyIncomingContext(_ data: [String: Any]) async {
    // Eski / sıra dışı teslim edilen paketleri yok say
    let ts = (data["timestamp"] as? Double) ?? 0
    if ts > 0 && ts < lastAppliedTimestamp { return }
    if ts > 0 { lastAppliedTimestamp = ts }

    if let incomingLang = data["language"] as? String, !incomingLang.isEmpty {
      let normalized = incomingLang.lowercased().hasPrefix("en") ? "en" : "tr"
      self.language = normalized
      defaults.set(normalized, forKey: "language")
    }

    if let url = data["apiBaseUrl"] as? String, !url.isEmpty {
      self.apiBaseUrl = url
      defaults.set(url, forKey: "apiBaseUrl")
    }

    if let incomingTarget = intValue(data["waterTargetMl"]), incomingTarget > 0 {
      self.waterTargetMl = incomingTarget
      defaults.set(incomingTarget, forKey: "waterTargetMl")
    }

    if let uid = intValue(data["userId"]) {
      let incomingToken = data["token"] as? String ?? ""
      if uid <= 0 || incomingToken.isEmpty {
        // iPhone'da çıkış yapıldı / hesap silindi
        clearSession()
        return
      }
      let changed = uid != self.userId || incomingToken != self.token
      self.userId = uid
      self.token = incomingToken
      defaults.set(uid, forKey: "userId")
      defaults.set(incomingToken, forKey: "token")
      if changed {
        todayMeals = []
        totalCalories = 0
        totalProtein = 0
        waterMl = 0
      }
    }

    if self.userId > 0 {
      await self.refreshDailyData()
    }
  }

  nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    Task { @MainActor in
      await self.applyIncomingContext(applicationContext)
    }
  }

  nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    Task { @MainActor in
      await self.applyIncomingContext(userInfo)
    }
  }

  nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
    Task { @MainActor in
      await self.applyIncomingContext(message)
    }
  }

  nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    let cachedContext = session.receivedApplicationContext
    Task { @MainActor in
      if !cachedContext.isEmpty {
        await self.applyIncomingContext(cachedContext)
      } else if self.userId > 0 {
        await self.refreshDailyData()
      }
    }
  }

  private func notifyPhoneDidUpdate(type: String) {
    let payload: [String: Any] = [
      "action": "watchUpdated",
      "type": type,
      "language": language,
      "timestamp": Date().timeIntervalSince1970,
    ]
    let session = WCSession.default
    guard session.activationState == .activated else { return }
    if session.isReachable {
      session.sendMessage(payload, replyHandler: nil, errorHandler: nil)
    } else {
      session.transferUserInfo(payload)
    }
  }

  // MARK: - Ağ

  private func makeRequest(_ path: String, method: String = "GET", body: [String: Any]? = nil) -> URLRequest? {
    guard let url = URL(string: "\(apiBaseUrl)\(path)") else { return nil }
    var req = URLRequest(url: url)
    req.httpMethod = method
    req.timeoutInterval = 30
    req.setValue(language, forHTTPHeaderField: "Accept-Language")
    if !token.isEmpty { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
    if let body = body {
      req.setValue("application/json", forHTTPHeaderField: "Content-Type")
      req.httpBody = try? JSONSerialization.data(withJSONObject: body)
    }
    return req
  }

  /// (status, json) döndürür; ağ hatasında nil
  private func send(_ req: URLRequest) async -> (Int, [String: Any]?)? {
    do {
      let (data, response) = try await URLSession.shared.data(for: req)
      let status = (response as? HTTPURLResponse)?.statusCode ?? 0
      let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
      return (status, json)
    } catch {
      return nil
    }
  }

  private func handleUnauthorized() {
    statusBanner = isEnglish
      ? "Session expired. Please open DietCo on your iPhone."
      : "Oturum süresi doldu. Lütfen iPhone'da DietCo'yu açın."
  }

  // 1) Günlük yenenler + su durumu
  func refreshDailyData() async {
    guard userId > 0, !token.isEmpty else { return }
    isLoading = true
    defer { isLoading = false }

    if let req = makeRequest("/api/progress/\(userId)?lang=\(language)"),
       let result = await send(req) {
      let (status, json) = result
      if status == 401 { handleUnauthorized(); return }
      if status == 200, let json = json {
        if let targets = json["targets"] as? [String: Any] {
          self.calorieTarget = Int(Double("\(targets["calorie_target"] ?? 2200)") ?? 2200)
          self.proteinTarget = Double("\(targets["protein_target"] ?? 140)") ?? 140
        }
        if let today = json["today"] as? [String: Any] {
          if let totals = today["totals"] as? [String: Any] {
            self.totalCalories = Int(Double("\(totals["total_calories"] ?? 0)") ?? 0)
            self.totalProtein = Double("\(totals["total_protein"] ?? 0)") ?? 0
          }
          if let mealsArr = today["meals"] as? [[String: Any]] {
            let fallbackMeal = isEnglish ? "Meal" : "Öğün"
            self.todayMeals = mealsArr.enumerated().map { idx, item in
              let itemId = Int("\(item["id"] ?? idx + 1)") ?? (idx + 1)
              let name = (item["food_name"] as? String) ?? (item["name"] as? String) ?? fallbackMeal
              let cals = Int(Double("\(item["calories"] ?? 0)") ?? 0)
              let prot = Double("\(item["protein_g"] ?? item["protein"] ?? 0)") ?? 0
              let t = item["time"] as? String
              return LoggedFoodItem(id: itemId, food_name: name, calories: cals, protein_g: prot, time: t)
            }
          }
        }
      }
    }

    if let req = makeRequest("/api/dashboard?lang=\(language)"),
       let result = await send(req) {
      let (status, json) = result
      if status == 401 { handleUnauthorized(); return }
      if status == 200, let json = json {
        self.waterMl = Int(Double("\(json["waterConsumed"] ?? json["water_ml"] ?? 0)") ?? 0)
        if let userObj = json["user"] as? [String: Any] {
          let w = Double("\(userObj["weight_kg"] ?? userObj["weight"] ?? 0)") ?? 0
          let g = userObj["goal"] as? String
          if w > 0 {
            let computed = computeWaterTargetMl(weightKg: w, goal: g)
            self.waterTargetMl = computed
            defaults.set(computed, forKey: "waterTargetMl")
          }
        }
      }
    }
  }

  // 2) Tek dokunuşla su ekle
  func addWater(amountMl: Int) async {
    guard userId > 0 else { return }
    let previous = self.waterMl
    self.waterMl += amountMl
    WKInterfaceDevice.current().play(.success)

    guard let req = makeRequest("/api/water/add", method: "POST", body: ["amount": amountMl, "language": language]) else { return }
    guard let result = await send(req) else {
      self.waterMl = previous
      WKInterfaceDevice.current().play(.failure)
      statusBanner = isEnglish ? "Connection error, water not saved." : "Bağlantı hatası, su kaydedilemedi."
      return
    }
    let (status, json) = result
    if status == 401 { self.waterMl = previous; handleUnauthorized(); return }
    if status == 200, let json = json {
      self.waterMl = Int(Double("\(json["waterConsumed"] ?? json["water_ml"] ?? self.waterMl)") ?? Double(self.waterMl))
      notifyPhoneDidUpdate(type: "water")
    } else {
      self.waterMl = previous
      statusBanner = (json?["error"] as? String) ?? (isEnglish ? "Water could not be saved." : "Su kaydedilemedi.")
    }
  }

  // 3) Sesli dikte ile öğün → DietCo AI (günlük AI hakkından 1 sohbet düşer)
  func logVoiceMeal(spokenText: String) async {
    let trimmed = spokenText.trimmingCharacters(in: .whitespacesAndNewlines)
    guard userId > 0, !trimmed.isEmpty else { return }

    isSendingMeal = true
    statusBanner = nil
    defer { isSendingMeal = false }

    guard let req = makeRequest("/api/chat", method: "POST", body: ["message": trimmed, "language": language]) else { return }
    guard let result = await send(req) else {
      WKInterfaceDevice.current().play(.failure)
      statusBanner = isEnglish ? "Connection error, please try again." : "Bağlantı hatası, tekrar deneyin."
      return
    }
    let (status, json) = result

    switch status {
    case 200:
      WKInterfaceDevice.current().play(.notification)
      let defaultReply = isEnglish ? "Meal logged!" : "Öğün kaydedildi!"
      self.statusBanner = (json?["reply"] as? String) ?? defaultReply
      await refreshDailyData()
      notifyPhoneDidUpdate(type: "meal")
    case 401:
      WKInterfaceDevice.current().play(.failure)
      handleUnauthorized()
    default:
      // 429 (günlük limit), 403 (AI izni), 503 (AI yoğun) → sunucunun açıklamasını göster
      WKInterfaceDevice.current().play(.failure)
      self.statusBanner = (json?["error"] as? String)
        ?? (isEnglish ? "Could not log the meal. Please try again." : "Öğün kaydedilemedi. Lütfen tekrar deneyin.")
    }
  }
}
