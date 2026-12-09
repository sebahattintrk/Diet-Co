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

  var isEnglish: Bool {
    language.lowercased().hasPrefix("en")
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
    let defaults = UserDefaults(suiteName: appGroupID) ?? UserDefaults.standard
    let savedId = defaults.integer(forKey: "userId")
    if savedId > 0 {
      self.userId = savedId
      self.token = defaults.string(forKey: "token") ?? ""
      if let url = defaults.string(forKey: "apiBaseUrl"), !url.isEmpty {
        self.apiBaseUrl = url
      }
      self.language = defaults.string(forKey: "language") ?? "tr"
      let savedWaterTarget = defaults.integer(forKey: "waterTargetMl")
      if savedWaterTarget > 0 {
        self.waterTargetMl = savedWaterTarget
      }
    }
  }

  func setLanguage(_ newLang: String) async {
    let normalized = newLang.lowercased().hasPrefix("en") ? "en" : "tr"
    guard normalized != self.language else { return }
    self.language = normalized
    self.statusBanner = nil

    let defaults = UserDefaults(suiteName: self.appGroupID) ?? UserDefaults.standard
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

  private func applyIncomingContext(_ data: [String: Any]) async {
    if let incomingLang = data["language"] as? String, !incomingLang.isEmpty {
      let normalized = incomingLang.lowercased().hasPrefix("en") ? "en" : "tr"
      self.language = normalized
      let defaults = UserDefaults(suiteName: self.appGroupID) ?? UserDefaults.standard
      defaults.set(normalized, forKey: "language")
    }

    if let action = data["action"] as? String, action == "refreshData" {
      if self.userId > 0 {
        await self.refreshDailyData()
      }
      return
    }

    guard let uid = data["userId"] as? Int else { return }
    self.userId = uid
    self.token = data["token"] as? String ?? ""
    if let url = data["apiBaseUrl"] as? String, !url.isEmpty {
      self.apiBaseUrl = url
    }

    let defaults = UserDefaults(suiteName: self.appGroupID) ?? UserDefaults.standard
    if let incomingTarget = data["waterTargetMl"] as? Int, incomingTarget > 0 {
      self.waterTargetMl = incomingTarget
      defaults.set(incomingTarget, forKey: "waterTargetMl")
    }

    defaults.set(self.userId, forKey: "userId")
    defaults.set(self.token, forKey: "token")
    defaults.set(self.apiBaseUrl, forKey: "apiBaseUrl")
    defaults.set(self.language, forKey: "language")

    await self.refreshDailyData()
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
      "timestamp": Date().timeIntervalSince1970
    ]
    WCSession.default.transferUserInfo(payload)
    if WCSession.default.isReachable {
      WCSession.default.sendMessage(payload, replyHandler: nil, errorHandler: nil)
    }
  }

  // 1) Günlük Yenenler + Su Durumunu ve Kişisel Su Hedefini Çek
  func refreshDailyData() async {
    guard userId > 0 else { return }
    isLoading = true
    defer { isLoading = false }

    if let url = URL(string: "\(apiBaseUrl)/api/progress/\(userId)?lang=\(language)") {
      var req = URLRequest(url: url)
      req.setValue(language, forHTTPHeaderField: "Accept-Language")
      if !token.isEmpty { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
      if let (data, _) = try? await URLSession.shared.data(for: req),
         let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
        if let targets = json["targets"] as? [String: Any] {
          self.calorieTarget = Int(Double("\(targets["calorie_target"] ?? 2200)") ?? 2200)
          self.proteinTarget = Double("\(targets["protein_target"] ?? 140)") ?? 140
          let wTarget = Int(Double("\(targets["water_target_ml"] ?? 0)") ?? 0)
          if wTarget > 0 {
            self.waterTargetMl = wTarget
          }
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

    if let dashUrl = URL(string: "\(apiBaseUrl)/api/dashboard?userId=\(userId)&lang=\(language)") {
      var req = URLRequest(url: dashUrl)
      req.setValue(language, forHTTPHeaderField: "Accept-Language")
      if !token.isEmpty { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
      if let (data, _) = try? await URLSession.shared.data(for: req),
         let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
        let waterVal = Int(Double("\(json["waterConsumed"] ?? json["water_ml"] ?? 0)") ?? 0)
        self.waterMl = waterVal

        let defaults = UserDefaults(suiteName: self.appGroupID) ?? UserDefaults.standard
        let explicitTarget = Int(Double("\(json["waterTarget"] ?? json["water_target_ml"] ?? 0)") ?? 0)
        if explicitTarget > 0 {
          self.waterTargetMl = explicitTarget
          defaults.set(explicitTarget, forKey: "waterTargetMl")
        } else if let userObj = json["user"] as? [String: Any] {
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

  // 2) Tek Dokunuşla Su Ekle (+200ml / +500ml) ve Telefona Haber Ver
  func addWater(amountMl: Int) async {
    guard userId > 0 else { return }
    WKInterfaceDevice.current().play(.success)
    self.waterMl += amountMl

    guard let url = URL(string: "\(apiBaseUrl)/api/water/add") else { return }
    var req = URLRequest(url: url)
    req.httpMethod = "POST"
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.setValue(language, forHTTPHeaderField: "Accept-Language")
    if !token.isEmpty { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }

    let body: [String: Any] = ["userId": userId, "amount": amountMl, "language": language]
    req.httpBody = try? JSONSerialization.data(withJSONObject: body)

    if let (data, _) = try? await URLSession.shared.data(for: req),
       let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
      let updatedWater = Int(Double("\(json["waterConsumed"] ?? json["water_ml"] ?? self.waterMl)") ?? Double(self.waterMl))
      self.waterMl = updatedWater
      notifyPhoneDidUpdate(type: "water")
    }
  }

  // 3) Sesli Dikte ile Gelen Öğünü DietCo AI'a Gönder ve Telefona Haber Ver
  func logVoiceMeal(spokenText: String) async {
    let trimmed = spokenText.trimmingCharacters(in: .whitespacesAndNewlines)
    guard userId > 0, !trimmed.isEmpty else { return }

    isSendingMeal = true
    statusBanner = nil
    defer { isSendingMeal = false }

    guard let url = URL(string: "\(apiBaseUrl)/api/chat") else { return }
    var req = URLRequest(url: url)
    req.httpMethod = "POST"
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.setValue(language, forHTTPHeaderField: "Accept-Language")
    if !token.isEmpty { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }

    let body: [String: Any] = [
      "userId": userId,
      "message": trimmed,
      "language": language
    ]
    req.httpBody = try? JSONSerialization.data(withJSONObject: body)

    do {
      let (data, _) = try await URLSession.shared.data(for: req)
      if let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
        WKInterfaceDevice.current().play(.notification)
        let defaultReply = isEnglish ? "Meal logged!" : "Öğün kaydedildi!"
        self.statusBanner = (json["reply"] as? String) ?? defaultReply
        await refreshDailyData()
        notifyPhoneDidUpdate(type: "meal")
      }
    } catch {
      WKInterfaceDevice.current().play(.failure)
      self.statusBanner = isEnglish
        ? "Connection error, please try again."
        : "Bağlantı hatası, tekrar deneyin."
    }
  }
}
