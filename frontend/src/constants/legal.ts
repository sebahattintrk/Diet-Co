// frontend/src/constants/legal.ts
// App Store 3.1.2 / 5.1.1: Paywall'da ve uygulama içinde erişilebilir, ÇALIŞAN bağlantılar.
// Bu adresler App Store Connect → Uygulama Bilgileri'ndeki Gizlilik Politikası URL'si ve
// (özel EULA kullanılmıyorsa) Apple Standart EULA ile birebir aynı olmalıdır.
export const LEGAL_URLS = {
  privacy: 'https://dietcoapp.com/privacy.html',
  terms: 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/',
  nutritionSource: 'https://fdc.nal.usda.gov/',
  manageSubscriptions: 'https://apps.apple.com/account/subscriptions',
  supportEmail: 'mailto:kurumsal@dietcoapp.com',
};

export const HEALTH_DISCLAIMER = {
  tr: 'DietCo kişisel beslenme takibi ve genel bilgilendirme amaçlıdır. Yapay zekâ yanıtları ve besin değerleri tahminidir; tıbbi tanı, tedavi veya diyetisyen/doktor danışmanlığı yerine geçmez. Kronik hastalığın, gebeliğin, yeme bozukluğu öykün veya ilaç kullanımın varsa beslenme değişikliği yapmadan önce sağlık profesyoneline danış.',
  en: 'DietCo is for personal nutrition tracking and general information only. AI answers and nutrition values are estimates and do not replace medical diagnosis, treatment, or advice from a doctor or dietitian. If you have a chronic condition, are pregnant, have a history of eating disorders or take medication, consult a healthcare professional before changing your diet.',
};

export const AI_DATA_SHARING = {
  tr: {
    title: 'Yapay Zekâ Veri Paylaşımı İzni',
    body:
      'AI Koç, öğün planı ve raporlar için yazdığın mesajlar ile profil bilgilerin (yaş, cinsiyet, boy, kilo, hedef, sağlık durumu, alerjiler, sevmediğin besinler ve öğün kayıtların) yanıt üretilmesi amacıyla Google’a (Gemini API) gönderilir. Bu veriler reklam için kullanılmaz ve satılmaz. İzni istediğin zaman Profil → Gizlilik bölümünden geri çekebilirsin; geri çekersen AI özellikleri kapanır, güvenli hazır menüler kullanılmaya devam eder.',
    accept: 'İzin Veriyorum',
    decline: 'Şimdi Değil',
    privacyLink: 'Gizlilik Politikasını Oku',
  },
  en: {
    title: 'AI Data Sharing Permission',
    body:
      'To power the AI Coach, meal plans and reports, your messages and profile data (age, gender, height, weight, goal, health conditions, allergies, disliked foods and food logs) are sent to Google (Gemini API) to generate responses. This data is never used for advertising or sold. You can withdraw permission anytime in Profile → Privacy; AI features will then be turned off and safety-checked standard menus will still be available.',
    accept: 'I Agree',
    decline: 'Not Now',
    privacyLink: 'Read Privacy Policy',
  },
};
