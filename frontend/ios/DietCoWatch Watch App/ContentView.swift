import SwiftUI

struct ContentView: View {
  @Environment(\.scenePhase) private var scenePhase
  @State private var session = WatchSessionManager()
  @State private var spokenMealText: String = ""
  @FocusState private var isDictationFocused: Bool

  private let emerald = Color(red: 16/255, green: 185/255, blue: 129/255)
  private let waterBlue = Color(red: 14/255, green: 165/255, blue: 233/255)

  private var languageTogglePill: some View {
    HStack(spacing: 4) {
      ForEach(["tr", "en"], id: \.self) { code in
        let isSelected = session.language == code
        Button {
          Task { await session.setLanguage(code) }
        } label: {
          Text(code.uppercased())
            .font(.system(size: 10, weight: .heavy))
            .foregroundColor(isSelected ? .black : .white)
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background(isSelected ? emerald : Color.white.opacity(0.14))
            .clipShape(Capsule())
        }
        .buttonStyle(.plain)
      }
    }
  }

  var body: some View {
    if session.userId == 0 {
      VStack(spacing: 10) {
        languageTogglePill
        Image(systemName: "applewatch.watchface")
          .font(.system(size: 30))
          .foregroundColor(emerald)
        Text("DietCo")
          .font(.headline)
        Text(
          session.isEnglish
            ? "Sign in to the DietCo app on your iPhone to continue."
            : "Devam etmek için iPhone'da DietCo uygulamasına giriş yapın."
        )
        .font(.caption2)
        .foregroundColor(.secondary)
        .multilineTextAlignment(.center)
      }
      .padding()
    } else {
      TabView {
        // EKRAN 1: GÜNLÜK KALORİ & BUGÜN YENENLER
        ScrollView {
          VStack(alignment: .leading, spacing: 10) {
            HStack {
              Text(session.isEnglish ? "TODAY" : "BUGÜN")
                .font(.system(size: 10, weight: .bold))
                .foregroundColor(emerald)
              Spacer()
              languageTogglePill
            }
            .padding(.horizontal, 2)

            HStack {
              VStack(alignment: .leading, spacing: 2) {
                Text("\(session.totalCalories) / \(session.calorieTarget)")
                  .font(.system(size: 17, weight: .heavy))
                Text("kcal · \(Int(session.totalProtein))g Protein")
                  .font(.system(size: 11))
                  .foregroundColor(.secondary)
              }
              Spacer()
              ZStack {
                Circle()
                  .stroke(Color.gray.opacity(0.25), lineWidth: 5)
                Circle()
                  .trim(from: 0, to: min(1.0, Double(session.totalCalories) / Double(max(1, session.calorieTarget))))
                  .stroke(emerald, style: StrokeStyle(lineWidth: 5, lineCap: .round))
                  .rotationEffect(.degrees(-90))
              }
              .frame(width: 36, height: 36)
            }
            .padding(10)
            .background(Color.white.opacity(0.08))
            .cornerRadius(14)

            Text(session.isEnglish ? "Logged Meals" : "Yenen Öğünler")
              .font(.caption)
              .fontWeight(.bold)
              .foregroundColor(.secondary)

            if session.todayMeals.isEmpty {
              Text(session.isEnglish ? "No meals logged yet." : "Henüz öğün kaydı yok.")
                .font(.caption2)
                .foregroundColor(.secondary)
                .padding(.top, 4)
            } else {
              ForEach(session.todayMeals) { meal in
                VStack(alignment: .leading, spacing: 3) {
                  Text(meal.food_name)
                    .font(.system(size: 12.5, weight: .semibold))
                    .lineLimit(2)
                  HStack {
                    Text("\(meal.calories) kcal")
                      .font(.system(size: 10.5, weight: .bold))
                      .foregroundColor(emerald)
                    Spacer()
                    Text("\(Int(meal.protein_g))g P")
                      .font(.system(size: 10.5))
                      .foregroundColor(.secondary)
                  }
                }
                .padding(8)
                .background(Color.white.opacity(0.06))
                .cornerRadius(10)
              }
            }
          }
          .padding(.horizontal, 4)
        }
        .refreshable {
          await session.refreshDailyData()
        }

        // EKRAN 2: SU BARI & TEK DOKUNUŞLA SU EKLEME
        VStack(spacing: 12) {
          HStack {
            Image(systemName: "drop.fill")
              .foregroundColor(waterBlue)
            Text(session.isEnglish ? "Water Tracker" : "Su Takibi")
              .font(.headline)
          }

          Text(String(format: "%.2f / %.1f L", Double(session.waterMl) / 1000.0, Double(session.waterTargetMl) / 1000.0))
            .font(.system(size: 18, weight: .heavy))

          GeometryReader { geo in
            ZStack(alignment: .leading) {
              RoundedRectangle(cornerRadius: 8)
                .fill(Color.white.opacity(0.15))
                .frame(height: 14)

              RoundedRectangle(cornerRadius: 8)
                .fill(waterBlue)
                .frame(
                  width: geo.size.width * min(1.0, CGFloat(session.waterMl) / CGFloat(max(1, session.waterTargetMl))),
                  height: 14
                )
            }
          }
          .frame(height: 14)
          .padding(.horizontal, 6)

          HStack(spacing: 8) {
            Button {
              Task { await session.addWater(amountMl: 200) }
            } label: {
              VStack(spacing: 4) {
                Text("+200 ml")
                  .font(.headline)
                Text(session.isEnglish ? "1 Glass" : "1 Bardak")
                  .font(.caption2)
                  .opacity(0.85)
              }
              .frame(maxWidth: .infinity)
              .padding(.vertical, 10)
            }
            .buttonStyle(.borderedProminent)
            .tint(.blue)

            Button {
              Task { await session.addWater(amountMl: 500) }
            } label: {
              VStack(spacing: 2) {
                Text("+500 ml")
                  .font(.system(size: 13, weight: .bold))
                Text(session.isEnglish ? "1 Bottle" : "1 Şişe")
                  .font(.system(size: 9))
                  .opacity(0.8)
              }
              .frame(maxWidth: .infinity)
              .padding(.vertical, 8)
            }
            .buttonStyle(.bordered)
            .tint(waterBlue)
          }
        }
        .padding(.horizontal, 4)

        // EKRAN 3: SESLİ YEMEK EKLEME (DİKTE -> DIETCO AI)
        ScrollView {
          VStack(spacing: 10) {
            TextFieldLink(
              prompt: Text(
                session.isEnglish
                  ? "What did you eat? Speak or type..."
                  : "Ne yedin? Söyle veya yaz..."
              )
            ) {
              VStack(spacing: 8) {
                ZStack {
                  Circle()
                    .fill(emerald.opacity(0.2))
                    .frame(width: 48, height: 48)
                  Image(systemName: "mic.fill")
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundColor(emerald)
                }

                Text(session.isEnglish ? "Voice Meal Log" : "Sesli Öğün Ekle")
                  .font(.system(size: 14, weight: .bold))

                Text(
                  spokenMealText.isEmpty
                    ? (session.isEnglish ? "Tap mic and speak..." : "Mikrofona dokun ve söyle...")
                    : spokenMealText
                )
                .font(.system(size: 12))
                .foregroundColor(spokenMealText.isEmpty ? .secondary : .primary)
                .multilineTextAlignment(.center)
                .padding(8)
                .frame(maxWidth: .infinity)
                .background(Color.white.opacity(0.1))
                .cornerRadius(10)
              }
            } onSubmit: { newValue in
              spokenMealText = newValue
              Task { await session.logVoiceMeal(spokenText: newValue) }
            }
            .buttonStyle(.plain)

            if session.isSendingMeal {
              ProgressView(session.isEnglish ? "AI analyzing..." : "AI analiz ediyor...")
                .font(.caption2)
            }

            if let banner = session.statusBanner {
              Text(banner)
                .font(.system(size: 11))
                .foregroundColor(emerald)
                .multilineTextAlignment(.center)
                .padding(6)
                .background(emerald.opacity(0.15))
                .cornerRadius(8)
            }
          }
          .padding(.horizontal, 4)
        }
      }
      .tabViewStyle(.page)
      .task {
        await session.refreshDailyData()
      }
      .onChange(of: scenePhase) { _, newPhase in
        if newPhase == .active {
          Task { await session.refreshDailyData() }
        }
      }
    }
  }
}
