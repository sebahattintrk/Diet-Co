// frontend/src/screens/AuthScreen.tsx
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Animated,
  Modal,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useTranslation } from 'react-i18next';

import { api } from '@/api/client';
import { useUserStore } from '@/store/userStore';
import i18n, { AppLanguage, changeAppLanguage } from '@/i18n';

import Constants from 'expo-constants';
import * as AuthSession from 'expo-auth-session';

import {
  AC,
  AuthBackground,
  AuthCard,
  AuthField,
  FadeSlide,
  GradientButton,
  Notice,
  PasswordStrength,
  TextLink,
  haptic,
  isPasswordValid,
} from './auth/AuthUI';
import { VerifyCodePanel } from './auth/VerifyCodePanel';
import { ForgotPasswordFlow } from './auth/ForgotPasswordFlow';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

WebBrowser.maybeCompleteAuthSession();

const AUTH_TR = {
  auth: {
    brandSubLogin: 'Kişisel AI diyetisyenine tekrar hoş geldin!',
    brandSubSignup: 'Hedeflerine yapay zeka desteğiyle ulaşmaya başla.',
    tabSignup: 'Kayıt Ol',
    tabLogin: 'Giriş Yap',
    googleBtn: 'Google ile Devam Et',
    orDivider: 'veya e-posta ile',
    googleConfigMissingTitle: 'Google Yapılandırması Eksik',
    googleConfigMissingDesc:
      'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID veya WEB_CLIENT_ID tanımlı değil.',
    googleErrorTitle: 'Google Giriş Hatası',
    googleErrorDesc: 'Google hesabı doğrulanamadı. Lütfen tekrar deneyin.',
    appleErrorTitle: 'Apple ile Giriş Hatası',
    appleErrorDesc: 'Apple kimliği doğrulanamadı. Lütfen tekrar deneyin.',
    allergiesLabel: 'GIDA ALERJİLERİN (ÖNEMLİ)',
    allergiesPlaceholder: 'Örn: yer fıstığı, yumurta, susam, karides',
    allergiesHint: 'Yazdığın alerjenler AI Koç, öğün planı ve öğün uyarlamada kesinlikle kullanılmaz.',
    fullNameLabel: 'AD SOYAD',
    fullNamePlaceholder: 'Adınız Soyadınız',
    emailLabel: 'E-POSTA',
    passwordLabel: 'ŞİFRE',
    passwordConfirmLabel: 'ŞİFRE TEKRAR',
    termsLink: 'Kullanım Koşulları',
    andText: ' ve ',
    kvkkLink: 'KVKK Aydınlatma Metni',
    termsSuffix: "'ni okudum, kabul ediyorum.",
    loginBtn: 'Giriş Yap',
    continueCreateProfile: 'Doğrulama Kodu Gönder',
    missingInfoTitle: 'Eksik Bilgi',
    missingEmailPass: 'Lütfen e-posta ve şifrenizi girin.',
    loginFailedTitle: 'Giriş Yapılamadı',
    loginFailedDesc: 'Bilgilerinizi kontrol edin.',
    missingNameDesc: 'Lütfen adınızı ve soyadınızı girin.',
    passMismatchTitle: 'Şifre Uyuşmazlığı',
    passMismatchDesc: 'Girdiğiniz şifreler birbiriyle eşleşmiyor.',
    securityWarnTitle: 'Güvenlik Uyarısı',
    securityWarnDesc: 'Şifren en az 8 karakter olmalı ve en az bir harf ile bir rakam içermeli.',
    consentRequiredTitle: 'Onay Gerekiyor',
    consentRequiredDesc: 'Lütfen Kullanım Koşulları ve KVKK metnini onaylayın.',
    step1Badge: 'ADIM 1 / 6',
    step1Title: 'Ana Hedefin Nedir?',
    step1Sub: 'Yapay zeka koçun kalori ve protein dengesini buna göre kuracak.',
    backBtn: 'Geri',
    continueBtn: 'Devam Et →',
    step2Badge: 'ADIM 2 / 6',
    step2Title: 'Fiziksel Bilgilerin',
    step2Sub:
      'Cinsiyet ve doğum tarihin, bazal metabolizma hızını (BMR) ve kalori hedefini kusursuz hesaplamak için temel faktördür.',
    genderLabel: 'BİYOLOJİK CİNSİYET',
    maleTitle: 'Erkek',
    femaleTitle: 'Kadın',
    birthDateLabel: 'DOĞUM TARİHİN',
    ageBadge: '{{age}} Yaşında',
    dayPlaceholder: 'Gün (DD)',
    monthPlaceholder: 'Ay (MM)',
    yearPlaceholder: 'Yıl (YYYY)',
    heightLabel: 'BOYUN (CM)',
    heightPlaceholder: 'Örn: 178',
    weightLabel: 'KİLON (KG)',
    weightPlaceholder: 'Örn: 76.5',
    goToMeasurementsBtn: 'Vücut Ölçülerine Geç →',
    step3Badge: 'ADIM 3 / 6',
    step3Title: 'Vücut Ölçülerin',
    step3Sub:
      'Gelişimini santim santim takip edebilmek için mezura ölçülerini gir. Bilmiyorsan şimdilik atlayabilirsin.',
    requiredMeasures: 'ZORUNLU ÖLÇÜLER (CM)',
    waistLabel: 'BEL ÇEVRESİ *',
    waistPlaceholder: 'Örn: 82',
    armLabel: 'KOL (BICEPS) *',
    armPlaceholder: 'Örn: 36',
    shoulderLabel: 'OMUZ ÇEVRESİ *',
    shoulderPlaceholder: 'Örn: 118',
    rightLegLabel: 'SAĞ BACAK *',
    rightLegPlaceholder: 'Örn: 56',
    leftLegLabel: 'SOL BACAK *',
    leftLegPlaceholder: 'Örn: 56',
    optionalMeasures: 'OPSİYONEL ÖLÇÜLER (CM)',
    chestLabel: 'GÖĞÜS ÇEVRESİ',
    hipLabel: 'KALÇA ÇEVRESİ',
    optionalPlaceholder: 'Opsiyonel',
    missingMeasureTitle: 'Eksik Ölçü',
    missingMeasureDesc:
      'Lütfen zorunlu alanları doldurun veya bilmiyorsanız "Şimdilik Atla" seçeneğine dokunun.',
    skipMeasurementsBtn: 'Ölçülerimi bilmiyorum, şimdilik atla',
    step4Badge: 'ADIM 4 / 6',
    step4Title: 'Günlük Aktivite & Meslek',
    step4Sub:
      'Günlük yaktığın enerjiyi (TDEE) hesaplayabilmemiz için spor sıklığını ve iş yerindeki temponu öğrenelim.',
    workoutDaysLabel: 'HAFTADA KAÇ GÜN SPOR YAPIYORSUN?',
    workoutHoursLabel: 'GÜNLÜK ORTALAMA SPOR SÜRESİ (SAAT)',
    workoutHoursPlaceholder: 'Örn: 1.5',
    occupationLabel: 'GÜNDELİK MESLEĞİN / UĞRAŞIN',
    occupationPlaceholder: 'Örn: Yazılımcı, Öğrenci, Garson, Kurye...',
    workActivityLabel: 'İŞ YERİNDEKİ HAREKETLİLİK DÜZEYİ',
    goToHealthBtn: 'Sağlık Durumuna Geç →',
    step5Badge: 'ADIM 5 / 6',
    step5Title: 'Sağlık & Rahatsızlıklar',
    step5Sub:
      'Yapay zeka koçun sana zarar verebilecek besinleri (örneğin çölyak için beyaz ekmek, diyabet için rafine şeker vb.) asla menüne eklemez.',
    healthWarningText:
      'Belirttiğiniz tüm rahatsızlıklar, öğün ve tarif üretiminde sıkı bir filtre olarak kullanılır.',
    selectConditionsLabel: 'VARSA RAHATSIZLIKLARINI SEÇİN',
    customConditionLabel: 'DİĞER VEYA ÖZEL HASSASİYETLERİN (İSTEĞE BAĞLI)',
    customConditionPlaceholder:
      'Örn: Fıstık alerjisi, böbrek taşı, gut hastalığı, safra kesesi problemi...',
    goToLifestyleBtn: 'Beslenme Tercihlerine Geç →',
    skipHealthBtn: 'Herhangi bir rahatsızlığım yok, atla',
    step6Badge: 'ADIM 6 / 6',
    step6Title: 'Beslenme Tercihlerin',
    step6Sub: 'Yapay zeka plan çıkarırken bütçeni aşmaz, sevmediğin yemekleri önermez.',
    dislikedLabel: 'SEVMEDİĞİN VEYA TÜKETMEDİĞİN BESİNLER',
    dislikedPlaceholder: 'Örn: Pırasa, mantar, balık, sakatat, brokoli (virgülle ayırabilirsin)',
    budgetLabel: 'AYLIK TAHMİNİ YEMEK BÜTÇEN (TL - İSTEĞE BAĞLI)',
    budgetPlaceholder: 'Örn: 4000',
    calculatePlanBtn: 'Planımı Güvenle Hesapla 🚀',
    registerFailedTitle: 'Kayıt Başarısız',
    phase1: 'Biyolojik cinsiyetine göre bazal metabolizma hızın (BMR) hesaplanıyor...',
    phase2: 'Vücut ölçülerin ve kas/yağ orantın analiz ediliyor...',
    phase3: 'Kişisel rahatsızlıklarına özel besin filtreleri uygulanıyor...',
    phase4: 'Kişisel AI koçun hazır! Başlıyoruz...',
    modalTermsTitle: 'Kullanım Koşulları',
    modalKvkkTitle: 'KVKK Aydınlatma Metni',
    modalAcceptBtn: 'Okudum, Kabul Ediyorum',
    goals: {
      fat_loss: { title: 'Kilo Vermek', desc: 'Yağ oranını düşür, fit bir görünüme kavuş' },
      muscle_gain: { title: 'Kas Kazanımı', desc: 'Hacim kazan, güç ve kas kütleni artır' },
      weight_gain: { title: 'Kilo Almak', desc: 'Sağlıklı kalori fazlasıyla kilo al' },
      maintain: { title: 'Formu Korumak', desc: 'Mevcut kilonu koruyup sağlıklı beslen' },
    },
    activities: {
      sedentary: { title: 'Masa Başı / Hareketsiz', desc: 'Günün çoğunda oturarak' },
      light: { title: 'Hafif Hareketli', desc: 'Ara sıra ayakta ve yürüme' },
      moderate: { title: 'Orta / Tempolu', desc: 'Sürekli ayakta ve hareket halinde' },
      heavy: { title: 'Ağır Fiziksel Emek', desc: 'Yoğun bedensel efor ve yük taşıma' },
    },
    conditions: {
      colyak: 'Çölyak Hastalığı',
      gluten: 'Gluten Hassasiyeti',
      laktoz: 'Laktoz İntoleransı',
      insulin: 'İnsülin Direnci',
      diyabet1: 'Tip 1 Diyabet',
      diyabet2: 'Tip 2 Diyabet',
      tansiyon: 'Hipertansiyon',
      kolesterol: 'Yüksek Kolesterol',
      hasimato: 'Haşimato Tiroidi',
      hipotiroidi: 'Hipotiroidi',
      reflu: 'Reflü',
      gastrit: 'Gastrit',
    },
  },
};

const AUTH_EN = {
  auth: {
    brandSubLogin: 'Welcome back to your personal AI nutritionist!',
    brandSubSignup: 'Start reaching your fitness goals powered by AI.',
    tabSignup: 'Sign Up',
    tabLogin: 'Log In',
    googleBtn: 'Continue with Google',
    orDivider: 'or with email',
    googleConfigMissingTitle: 'Google Configuration Missing',
    googleConfigMissingDesc:
      'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID or WEB_CLIENT_ID is not configured.',
    googleErrorTitle: 'Google Sign-In Error',
    googleErrorDesc: 'Could not verify your Google account. Please try again.',
    appleErrorTitle: 'Sign in with Apple Error',
    appleErrorDesc: 'Could not verify your Apple ID. Please try again.',
    allergiesLabel: 'FOOD ALLERGIES (IMPORTANT)',
    allergiesPlaceholder: 'e.g. peanut, egg, sesame, shrimp',
    allergiesHint: 'Listed allergens are strictly excluded from the AI Coach, meal plans and meal customization.',
    fullNameLabel: 'FULL NAME',
    fullNamePlaceholder: 'Your Full Name',
    emailLabel: 'EMAIL',
    passwordLabel: 'PASSWORD',
    passwordConfirmLabel: 'CONFIRM PASSWORD',
    termsLink: 'Terms of Use',
    andText: ' and ',
    kvkkLink: 'Privacy & Data Protection Policy',
    termsSuffix: ' — I have read and accept.',
    loginBtn: 'Log In',
    continueCreateProfile: 'Continue (Build Your Profile) →',
    missingInfoTitle: 'Missing Information',
    missingEmailPass: 'Please enter your email and password.',
    loginFailedTitle: 'Login Failed',
    loginFailedDesc: 'Please check your credentials.',
    missingNameDesc: 'Please enter your full name.',
    passMismatchTitle: 'Password Mismatch',
    passMismatchDesc: 'The passwords you entered do not match.',
    securityWarnTitle: 'Security Notice',
    securityWarnDesc: 'Your password must be at least 8 characters and contain a letter and a number.',
    consentRequiredTitle: 'Consent Required',
    consentRequiredDesc: 'Please accept the Terms of Use and Privacy Policy.',
    step1Badge: 'STEP 1 / 6',
    step1Title: 'What Is Your Main Goal?',
    step1Sub: 'Your AI coach will tailor your calorie and protein targets accordingly.',
    backBtn: 'Back',
    continueBtn: 'Continue →',
    step2Badge: 'STEP 2 / 6',
    step2Title: 'Physical Details',
    step2Sub:
      'Your biological sex and birth date are key factors for accurately calculating your Basal Metabolic Rate (BMR) and calorie target.',
    genderLabel: 'BIOLOGICAL SEX',
    maleTitle: 'Male',
    femaleTitle: 'Female',
    birthDateLabel: 'DATE OF BIRTH',
    ageBadge: '{{age}} Years Old',
    dayPlaceholder: 'Day (DD)',
    monthPlaceholder: 'Month (MM)',
    yearPlaceholder: 'Year (YYYY)',
    heightLabel: 'HEIGHT (CM)',
    heightPlaceholder: 'e.g. 178',
    weightLabel: 'WEIGHT (KG)',
    weightPlaceholder: 'e.g. 76.5',
    goToMeasurementsBtn: 'Next: Body Measurements →',
    step3Badge: 'STEP 3 / 6',
    step3Title: 'Body Measurements',
    step3Sub:
      'Enter your tape measurements to track your progress centimeter by centimeter. You can skip this for now if unsure.',
    requiredMeasures: 'REQUIRED MEASUREMENTS (CM)',
    waistLabel: 'WAIST *',
    waistPlaceholder: 'e.g. 82',
    armLabel: 'ARM (BICEPS) *',
    armPlaceholder: 'e.g. 36',
    shoulderLabel: 'SHOULDERS *',
    shoulderPlaceholder: 'e.g. 118',
    rightLegLabel: 'RIGHT THIGH *',
    rightLegPlaceholder: 'e.g. 56',
    leftLegLabel: 'LEFT THIGH *',
    leftLegPlaceholder: 'e.g. 56',
    optionalMeasures: 'OPTIONAL MEASUREMENTS (CM)',
    chestLabel: 'CHEST',
    hipLabel: 'HIPS',
    optionalPlaceholder: 'Optional',
    missingMeasureTitle: 'Missing Measurement',
    missingMeasureDesc:
      'Please fill in the required fields or tap "Skip for Now" if you do not know them.',
    skipMeasurementsBtn: "I don't know my measurements, skip for now",
    step4Badge: 'STEP 4 / 6',
    step4Title: 'Daily Activity & Occupation',
    step4Sub:
      'Let us know your workout frequency and daily work pace to calculate your Total Daily Energy Expenditure (TDEE).',
    workoutDaysLabel: 'HOW MANY DAYS A WEEK DO YOU WORK OUT?',
    workoutHoursLabel: 'AVERAGE DAILY WORKOUT DURATION (HOURS)',
    workoutHoursPlaceholder: 'e.g. 1.5',
    occupationLabel: 'DAILY OCCUPATION / PROFESSION',
    occupationPlaceholder: 'e.g. Software Engineer, Student, Server, Courier...',
    workActivityLabel: 'WORKPLACE ACTIVITY LEVEL',
    goToHealthBtn: 'Next: Health Conditions →',
    step5Badge: 'STEP 5 / 6',
    step5Title: 'Health & Conditions',
    step5Sub:
      'Your AI coach will strictly exclude foods that may harm you (e.g. white bread for celiac, refined sugar for diabetes).',
    healthWarningText:
      'All selected conditions act as a strict safety filter during meal and recipe generation.',
    selectConditionsLabel: 'SELECT ANY APPLICABLE CONDITIONS',
    customConditionLabel: 'OTHER OR SPECIFIC SENSITIVITIES (OPTIONAL)',
    customConditionPlaceholder:
      'e.g. Peanut allergy, kidney stones, gout, gallbladder sensitivity...',
    goToLifestyleBtn: 'Next: Food Preferences →',
    skipHealthBtn: 'I have no health conditions, skip',
    step6Badge: 'STEP 6 / 6',
    step6Title: 'Food Preferences',
    step6Sub: 'Your AI plan stays within your budget and avoids foods you dislike.',
    dislikedLabel: 'DISLIKED OR AVOIDED FOODS',
    dislikedPlaceholder: 'e.g. Leeks, mushrooms, fish, offal, broccoli (comma-separated)',
    budgetLabel: 'ESTIMATED MONTHLY FOOD BUDGET (OPTIONAL)',
    budgetPlaceholder: 'e.g. 4000',
    calculatePlanBtn: 'Safely Calculate My Plan 🚀',
    registerFailedTitle: 'Registration Failed',
    phase1: 'Calculating your Basal Metabolic Rate (BMR) based on biological sex...',
    phase2: 'Analyzing your body measurements and muscle/fat ratio...',
    phase3: 'Applying personalized dietary safety filters for your health profile...',
    phase4: 'Your personal AI coach is ready! Let’s begin...',
    modalTermsTitle: 'Terms of Use',
    modalKvkkTitle: 'Privacy & Data Protection Policy',
    modalAcceptBtn: 'I Have Read and Accept',
    goals: {
      fat_loss: { title: 'Lose Weight', desc: 'Lower body fat percentage and get lean' },
      muscle_gain: { title: 'Build Muscle', desc: 'Gain volume, strength, and lean mass' },
      weight_gain: { title: 'Gain Weight', desc: 'Gain weight with a healthy calorie surplus' },
      maintain: { title: 'Maintain Form', desc: 'Maintain your current weight and eat clean' },
    },
    activities: {
      sedentary: { title: 'Desk / Sedentary', desc: 'Seated for most of the day' },
      light: { title: 'Lightly Active', desc: 'Occasionally standing and walking' },
      moderate: { title: 'Moderate / Active', desc: 'Frequently on your feet and moving' },
      heavy: { title: 'Heavy Physical Labor', desc: 'Intense physical effort and lifting' },
    },
    conditions: {
      colyak: 'Celiac Disease',
      gluten: 'Gluten Sensitivity',
      laktoz: 'Lactose Intolerance',
      insulin: 'Insulin Resistance',
      diyabet1: 'Type 1 Diabetes',
      diyabet2: 'Type 2 Diabetes',
      tansiyon: 'Hypertension',
      kolesterol: 'High Cholesterol',
      hasimato: "Hashimoto's Thyroiditis",
      hipotiroidi: 'Hypothyroidism',
      reflu: 'Acid Reflux (GERD)',
      gastrit: 'Gastritis',
    },
  },
};

try {
  i18n.addResourceBundle('tr', 'translation', AUTH_TR, true, true);
  i18n.addResourceBundle('en', 'translation', AUTH_EN, true, true);
} catch (_) {}

type Step = 'auth' | 'verify' | 'forgot' | 'goal' | 'biometrics' | 'measurements' | 'activity' | 'health' | 'lifestyle' | 'processing';
type LegalModalType = 'terms' | 'kvkk' | null;

const GOAL_DEFS = [
  { id: 'fat_loss', icon: 'flame' },
  { id: 'muscle_gain', icon: 'barbell' },
  { id: 'weight_gain', icon: 'trending-up' },
  { id: 'maintain', icon: 'shield-checkmark' },
] as const;

const CONDITION_DEFS = [
  { id: 'colyak', trLabel: 'Çölyak Hastalığı', icon: 'nutrition-outline' },
  { id: 'gluten', trLabel: 'Gluten Hassasiyeti', icon: 'nutrition-outline' },
  { id: 'laktoz', trLabel: 'Laktoz İntoleransı', icon: 'water-outline' },
  { id: 'insulin', trLabel: 'İnsülin Direnci', icon: 'fitness-outline' },
  { id: 'diyabet1', trLabel: 'Tip 1 Diyabet', icon: 'medical-outline' },
  { id: 'diyabet2', trLabel: 'Tip 2 Diyabet', icon: 'medical-outline' },
  { id: 'tansiyon', trLabel: 'Hipertansiyon', icon: 'pulse-outline' },
  { id: 'kolesterol', trLabel: 'Yüksek Kolesterol', icon: 'heart-outline' },
  { id: 'hasimato', trLabel: 'Haşimato Tiroidi', icon: 'body-outline' },
  { id: 'hipotiroidi', trLabel: 'Hipotiroidi', icon: 'body-outline' },
  { id: 'reflu', trLabel: 'Reflü', icon: 'flame-outline' },
  { id: 'gastrit', trLabel: 'Gastrit', icon: 'flame-outline' },
] as const;

export const AuthScreen = () => {

  const isExpoGo = Constants.executionEnvironment === 'storeClient';
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '';
const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';

// iOS Client ID'nin başındaki numarayı alıp ters scheme oluşturur (com.googleusercontent.apps.XXXX)
const iosUrlScheme = iosClientId
  ? `com.googleusercontent.apps.${iosClientId.replace('.apps.googleusercontent.com', '')}`
  : 'dietco';

const redirectUri = AuthSession.makeRedirectUri({
  native: `${iosUrlScheme}:/oauthredirect`,
});

  const { t, i18n: i18nInstance } = useTranslation();
  const currentLang: AppLanguage = i18nInstance.language?.startsWith('en') ? 'en' : 'tr';
  const setAuth = useUserStore((s) => s.setAuth);

  const [step, setStep] = useState<Step>('auth');
  const [isLogin, setIsLogin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  // Google veya Apple ile ilk kayıt (şifresiz, sunucu imzalı registrationToken ile)
  const [isGoogleRegistration, setIsGoogleRegistration] = useState(false);
  const [registrationToken, setRegistrationToken] = useState('');
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [allergies, setAllergies] = useState('');

  const [legalModal, setLegalModal] = useState<LegalModalType>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(false);

  // E-posta doğrulamalı kayıt / doğrulanmamış eski hesap girişi
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState('');
  const [pendingFingerprint, setPendingFingerprint] = useState('');
  const [verifyPurpose, setVerifyPurpose] = useState<'register' | 'login'>('register');
  const [verifyResendIn, setVerifyResendIn] = useState(60);
  const [isEmailRegistration, setIsEmailRegistration] = useState(false);
  const [justVerified, setJustVerified] = useState(false);
  const emailRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [finalUser, setFinalUser] = useState<any>(null);
  const [finalToken, setFinalToken] = useState<string>('');

  const [selectedGoal, setSelectedGoal] = useState('muscle_gain');
  const [gender, setGender] = useState<'male' | 'female'>('male');

  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');

  const monthInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const yearInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [waistCm, setWaistCm] = useState('');
  const [armCm, setArmCm] = useState('');
  const [shoulderCm, setShoulderCm] = useState('');
  const [rightLegCm, setRightLegCm] = useState('');
  const [leftLegCm, setLeftLegCm] = useState('');
  const [chestCm, setChestCm] = useState('');
  const [hipCm, setHipCm] = useState('');

  const [workoutDays, setWorkoutDays] = useState(4);
  const [workoutHours, setWorkoutHours] = useState('1.0');
  const [occupation, setOccupation] = useState('');
  const [workActivityLevel, setWorkActivityLevel] = useState('sedentary');

  const [selectedConditions, setSelectedConditions] = useState<string[]>([]);
  const [customCondition, setCustomCondition] = useState('');

  const [dislikedFoods, setDislikedFoods] = useState('');
  const [budget, setBudget] = useState('');

  // Google OAuth İsteği
  const [request, response, promptAsync] = Google.useAuthRequest({
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || 'placeholder-ios-client-id',
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || 'placeholder-web-client-id',
    scopes: ['profile', 'email'],
  });

  useEffect(() => {
    if (response?.type === 'success') {
      const accessToken = response.authentication?.accessToken;
      const idToken = response.params?.id_token;
      if (accessToken || idToken) {
        verifyGoogleAuth(accessToken, idToken);
      } else {
        setGoogleLoading(false);
      }
    } else if (response?.type === 'error' || response?.type === 'dismiss' || response?.type === 'cancel') {
      setGoogleLoading(false);
    }
  }, [response]);

  const verifyGoogleAuth = async (accessToken?: string, idToken?: string) => {
    setGoogleLoading(true);
    try {
      const res = await api.post('/api/auth/google', {
        accessToken,
        idToken,
        language: currentLang,
      });

      if (res.data?.isNewUser && res.data?.googleUser) {
        // İlk defa Google ile giriyor: bilgileri otomatik doldur ve doğrudan Adım 1'e geçir
        setIsGoogleRegistration(true);
        setIsEmailRegistration(false);
        setJustVerified(false);
        setRegistrationToken(res.data.registrationToken || '');
        setName(res.data.googleUser.name || '');
        setEmail(res.data.googleUser.email || '');
        setAgreedTerms(true);
        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (_) {}
        setStep('goal');
      } else if (res.data?.token && res.data?.user) {
        // Mevcut Google kullanıcısı: doğrudan otomatik giriş yap
        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (_) {}
        await setAuth(res.data.token, res.data.user);
      }
    } catch (err: any) {
      Alert.alert(
        t('auth.googleErrorTitle'),
        err?.response?.data?.error || t('auth.googleErrorDesc')
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGooglePress = async () => {
    const iosId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
    const webId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    if (!iosId && !webId) {
      Alert.alert(t('auth.googleConfigMissingTitle'), t('auth.googleConfigMissingDesc'));
      return;
    }
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (_) {}
    setGoogleLoading(true);
    await promptAsync();
  };

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    AppleAuthentication.isAvailableAsync()
      .then(setAppleAvailable)
      .catch(() => setAppleAvailable(false));
  }, []);

  // Sign in with Apple (App Store 4.8: Google girişi sunan uygulamalarda zorunlu)
  const handleApplePress = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (_) {}
    setAppleLoading(true);
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) throw new Error('missing_identity_token');

      const res = await api.post('/api/auth/apple', {
        identityToken: credential.identityToken,
        authorizationCode: credential.authorizationCode,
        fullName: {
          givenName: credential.fullName?.givenName || null,
          familyName: credential.fullName?.familyName || null,
        },
        email: credential.email || null,
        language: currentLang,
      });

      if (res.data?.isNewUser) {
        setIsGoogleRegistration(true);
        setIsEmailRegistration(false);
        setJustVerified(false);
        setRegistrationToken(res.data.registrationToken || '');
        setName(res.data.appleUser?.name || '');
        setEmail(res.data.appleUser?.email || '');
        setAgreedTerms(true);
        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (_) {}
        setStep('goal');
      } else if (res.data?.token && res.data?.user) {
        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (_) {}
        await setAuth(res.data.token, res.data.user);
      }
    } catch (err: any) {
      if (err?.code === 'ERR_REQUEST_CANCELED' || err?.code === 'ERR_CANCELED') return;
      Alert.alert(t('auth.appleErrorTitle'), err?.response?.data?.error || t('auth.appleErrorDesc'));
    } finally {
      setAppleLoading(false);
    }
  };

  const handleSwitchLanguage = async (lang: AppLanguage) => {
    if (lang === currentLang) return;
    try {
      Haptics.selectionAsync();
    } catch (_) {}
    await changeAppLanguage(lang);
  };

  const toggleCondition = (trLabel: string) => {
    try {
      Haptics.selectionAsync();
    } catch (_) {}
    if (selectedConditions.includes(trLabel)) {
      setSelectedConditions((prev) => prev.filter((item) => item !== trLabel));
    } else {
      setSelectedConditions((prev) => [...prev, trLabel]);
    }
  };

  const getCalculatedAge = () => {
    const d = parseInt(birthDay, 10);
    const m = parseInt(birthMonth, 10);
    const y = parseInt(birthYear, 10);

    if (!d || !m || !y || y < 1920 || y > new Date().getFullYear() || m < 1 || m > 12 || d < 1 || d > 31) {
      return null;
    }

    const birth = new Date(y, m - 1, d);
    const today = new Date();
    let ageVal = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      ageVal--;
    }
    return ageVal > 0 ? ageVal : null;
  };

  const calculatedAge = getCalculatedAge();

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;
  const [processPhase, setProcessPhase] = useState('');

  useEffect(() => {
    if (step === 'processing') {
      setProcessPhase(t('auth.phase1'));

      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.2, duration: 800, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1.0, duration: 800, useNativeDriver: true }),
        ])
      ).start();

      Animated.timing(progressAnim, {
        toValue: 1,
        duration: 3800,
        useNativeDriver: false,
      }).start();

      const t1 = setTimeout(() => {
        setProcessPhase(t('auth.phase2'));
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }, 1200);

      const t2 = setTimeout(() => {
        setProcessPhase(t('auth.phase3'));
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }, 2400);

      const t3 = setTimeout(async () => {
        setProcessPhase(t('auth.phase4'));
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

        if (finalToken && finalUser) {
          await setAuth(finalToken, finalUser);
        }
      }, 3700);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    }
  }, [step, finalToken, finalUser, t]);

  const normalizedEmail = email.trim().toLowerCase();

  // Sihirbazdan / doğrulamadan giriş ekranına güvenli dönüş (kayıt durumunu temizler)
  const resetToAuth = (switchToLogin = false) => {
    setIsGoogleRegistration(false);
    setIsEmailRegistration(false);
    setRegistrationToken('');
    setJustVerified(false);
    setFormError(null);
    if (switchToLogin) {
      setIsLogin(true);
      setPassword('');
      setPasswordConfirm('');
    }
    setStep('auth');
  };

  const switchMode = (login: boolean) => {
    if (login === isLogin) return;
    haptic.select();
    setFormError(null);
    setIsLogin(login);
  };

  // Çift gönderim kilidi (klavye "Git" + buton aynı anda): yalnızca tek istek gider
  const submittingRef = useRef(false);
  const handleInitialAuth = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    try {
      await handleInitialAuthInner();
    } finally {
      submittingRef.current = false;
    }
  };

  const handleInitialAuthInner = async () => {
    setFormError(null);
    if (!normalizedEmail || !password) {
      setFormError(t('auth.missingEmailPass'));
      haptic.error();
      return;
    }
    if (!EMAIL_RE.test(normalizedEmail)) {
      setFormError(t('authFlow.invalidEmail'));
      haptic.error();
      return;
    }

    if (isLogin) {
      setLoading(true);
      try {
        const res = await api.post('/api/auth/login', { email: normalizedEmail, password, language: currentLang });
        haptic.success();
        await setAuth(res.data.token, res.data.user);
      } catch (err: any) {
        const data = err?.response?.data;
        if (err?.response?.status === 403 && data?.code === 'EMAIL_NOT_VERIFIED') {
          // Doğrulanmamış (eski) hesap: kod e-postaya gönderildi → doğrulama adımı
          setVerifyPurpose('login');
          setVerifyResendIn(Number(data.resendIn) || 60);
          setStep('verify');
        } else {
          haptic.error();
          setFormError(data?.error || err?.message || t('auth.loginFailedDesc'));
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!name.trim()) {
      setFormError(t('auth.missingNameDesc'));
      haptic.error();
      return;
    }
    if (!isPasswordValid(password)) {
      setFormError(t('authFlow.weakPasswordDesc'));
      haptic.error();
      return;
    }
    if (password !== passwordConfirm) {
      setFormError(t('auth.passMismatchDesc'));
      haptic.error();
      return;
    }
    if (!agreedTerms) {
      setFormError(t('auth.consentRequiredDesc'));
      haptic.error();
      return;
    }

    // Aynı bilgilerle 60 sn içinde tekrar basılırsa yeni kod istemek yerine doğrulamaya dön
    const fingerprint = `${normalizedEmail}|${name.trim()}|${password}`;
    setLoading(true);
    try {
      const res = await api.post('/api/auth/register/start', {
        name: name.trim(),
        email: normalizedEmail,
        password,
        language: currentLang,
      });
      setPendingId(res.data.pendingId);
      setPendingFingerprint(fingerprint);
      setVerifyPurpose('register');
      setVerifyResendIn(Number(res.data.resendIn) || 60);
      haptic.success();
      setStep('verify');
    } catch (err: any) {
      const data = err?.response?.data;
      haptic.error();
      if (data?.code === 'EMAIL_IN_USE') {
        Alert.alert(t('authFlow.emailInUseTitle'), data.error, [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('authFlow.forgotLink'), onPress: () => setStep('forgot') },
          { text: t('authFlow.goToLogin'), onPress: () => resetToAuth(true) },
        ]);
      } else if (data?.code === 'CODE_COOLDOWN' && pendingId && pendingFingerprint === fingerprint) {
        setVerifyPurpose('register');
        setVerifyResendIn(Number(data.retryAfter) || 60);
        setStep('verify');
      } else {
        setFormError(data?.error || err?.message || t('authFlow.genericError'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (code: string) => {
    try {
      if (verifyPurpose === 'login') {
        const res = await api.post('/api/auth/login/verify', { email: normalizedEmail, code, language: currentLang });
        await setAuth(res.data.token, res.data.user);
        return;
      }
      const res = await api.post('/api/auth/register/verify', {
        email: normalizedEmail,
        code,
        pendingId,
        language: currentLang,
      });
      if (res.data?.token && res.data?.user) {
        // Bu e-postayla açılmış doğrulanmamış bir kayıt vardı → gerçek sahibi olarak devralındı
        await setAuth(res.data.token, res.data.user);
        return;
      }
      setRegistrationToken(res.data.registrationToken);
      setIsEmailRegistration(true);
      setIsGoogleRegistration(false);
      setPendingId('');
      setPendingFingerprint('');
      setPassword('');
      setPasswordConfirm('');
      setJustVerified(true);
      setStep('goal');
    } catch (err: any) {
      const data = err?.response?.data;
      if (data?.code === 'EMAIL_IN_USE') {
        Alert.alert(t('authFlow.emailInUseTitle'), data.error);
        resetToAuth(true);
        return;
      }
      return { error: data?.error || err?.message || t('authFlow.genericError') };
    }
  };

  const handleResendCode = async () => {
    try {
      const res =
        verifyPurpose === 'login'
          ? await api.post('/api/auth/login/resend', { email: normalizedEmail, language: currentLang })
          : await api.post('/api/auth/register/resend', { email: normalizedEmail, pendingId, language: currentLang });
      return { resendIn: Number(res.data?.resendIn) || 60 };
    } catch (err: any) {
      const data = err?.response?.data;
      return { error: data?.error || err?.message || t('authFlow.genericError'), resendIn: data?.retryAfter };
    }
  };

  const handleMeasurementsSubmit = () => {
    if (!waistCm || !armCm || !shoulderCm || !rightLegCm || !leftLegCm) {
      Alert.alert(t('auth.missingMeasureTitle'), t('auth.missingMeasureDesc'));
      return;
    }
    Haptics.selectionAsync();
    setStep('activity');
  };

  const handleCompleteRegistration = async () => {
    setLoading(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    let formattedBirthDate: string | null = null;
    if (birthYear && birthMonth && birthDay) {
      const d = birthDay.padStart(2, '0');
      const m = birthMonth.padStart(2, '0');
      formattedBirthDate = `${birthYear}-${m}-${d}`;
    }

    const fullConditionsList = [...selectedConditions];
    if (customCondition.trim()) {
      fullConditionsList.push(customCondition.trim());
    }
    const combinedHealthConditions = fullConditionsList.join(', ');

    try {
      const payload = {
        name,
        email,
        // Doğrulanmış e-posta kaydında şifre sunucuda bekleyen kayıttan alınır (istemci tekrar göndermez)
        ...(isGoogleRegistration || isEmailRegistration ? {} : { password }),
        goal: selectedGoal,
        gender,
        age: calculatedAge || 24,
        birth_date: formattedBirthDate,
        height_cm: parseFloat(height) || null,
        weight_kg: parseFloat(weight) || null,
        waist_cm: waistCm ? parseFloat(waistCm) : null,
        arm_cm: armCm ? parseFloat(armCm) : null,
        shoulder_cm: shoulderCm ? parseFloat(shoulderCm) : null,
        right_leg_cm: rightLegCm ? parseFloat(rightLegCm) : null,
        left_leg_cm: leftLegCm ? parseFloat(leftLegCm) : null,
        chest_cm: chestCm ? parseFloat(chestCm) : null,
        hip_cm: hipCm ? parseFloat(hipCm) : null,
        workout_days_per_week: workoutDays,
        workout_hours_per_day: parseFloat(workoutHours) || 1.0,
        occupation: occupation || null,
        work_activity_level: workActivityLevel,
        health_conditions: combinedHealthConditions,
        allergies: allergies,
        disliked_foods: dislikedFoods,
        budget: budget ? parseFloat(budget) : null,
        language: currentLang,
      };

      const endpoint = isGoogleRegistration
        ? '/api/auth/complete-social-registration'
        : '/api/auth/complete-registration';

      const res = await api.post(
        endpoint,
        isGoogleRegistration || isEmailRegistration ? { ...payload, registrationToken } : payload
      );
      setFinalToken(res.data.token);
      setFinalUser(res.data.user);
      setStep('processing');
    } catch (err: any) {
      const data = err?.response?.data;
      if (data?.code === 'REGISTRATION_TOKEN_INVALID' || data?.code === 'EMAIL_IN_USE') {
        Alert.alert(
          data?.code === 'EMAIL_IN_USE' ? t('authFlow.emailInUseTitle') : t('authFlow.sessionExpiredTitle'),
          data?.error || t('authFlow.genericError')
        );
        resetToAuth(data?.code === 'EMAIL_IN_USE');
      } else {
        Alert.alert(t('auth.registerFailedTitle'), data?.error || err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  if (step === 'processing') {
    return (
      <View style={styles.cinematicContainer}>
        <View style={styles.cinematicCenter}>
          <Animated.View style={[styles.aiCoreGlow, { transform: [{ scale: pulseAnim }] }]}>
            <View style={styles.aiCoreInner}>
              <Ionicons name="sparkles" size={48} color="#FFFFFF" />
            </View>
          </Animated.View>

          <Text style={styles.cinematicTitle}>DietCo AI Engine</Text>
          <Text style={styles.cinematicSubtitle}>{processPhase}</Text>

          <View style={styles.cinematicProgressTrack}>
            <Animated.View
              style={[
                styles.cinematicProgressBar,
                {
                  width: progressAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0%', '100%'],
                  }),
                },
              ]}
            />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
    <AuthBackground />
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets={false}
        >
          {/* Üst satır: marka + dil seçici (HomeScreen düzeni) */}
          <View style={styles.langRow}>
            <View style={styles.brandRow}>
              <View style={styles.brandRing}>
                <Image
                  source={require('../../assets/Diet-Co-Adaptive-icon.png')}
                  style={styles.brandLogo}
                  resizeMode="contain"
                />
              </View>
              <Text style={styles.brandName}>DietCo</Text>
            </View>
            <View style={styles.langSwitch}>
              {(
                [
                  { code: 'tr', flag: '🇹🇷', label: 'TR' },
                  { code: 'en', flag: '🇬🇧', label: 'EN' },
                ] as const
              ).map((item) => {
                const active = currentLang === item.code;
                return (
                  <TouchableOpacity
                    key={item.code}
                    onPress={() => handleSwitchLanguage(item.code)}
                    style={[styles.langChip, active && styles.langChipActive]}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.langFlag}>{item.flag}</Text>
                    <Text style={[styles.langCode, active && styles.langCodeActive]}>
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {step === 'auth' && (
            <FadeSlide key={isLogin ? 'login' : 'signup'}>
              <View style={styles.header}>
                <Text style={styles.brandTitle}>
                  {isLogin ? t('authFlow.welcomeTitleLogin') : t('authFlow.welcomeTitleSignup')}
                </Text>
                <Text style={styles.brandSubtitle}>
                  {isLogin ? t('authFlow.welcomeSubLogin') : t('authFlow.welcomeSubSignup')}
                </Text>
              </View>

              {/* Kayıt Ol / Giriş Yap */}
              <View style={styles.tabContainer}>
                <TouchableOpacity
                  style={[styles.tabBtn, !isLogin && styles.tabBtnActive]}
                  onPress={() => switchMode(false)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: !isLogin }}
                >
                  <Text style={[styles.tabBtnText, !isLogin && styles.tabBtnTextActive]}>{t('auth.tabSignup')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.tabBtn, isLogin && styles.tabBtnActive]}
                  onPress={() => switchMode(true)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isLogin }}
                >
                  <Text style={[styles.tabBtnText, isLogin && styles.tabBtnTextActive]}>{t('auth.tabLogin')}</Text>
                </TouchableOpacity>
              </View>

              <AuthCard contentStyle={{ padding: 20 }}>
                {/* Sign in with Apple (iOS) — App Store 4.8 */}
                {Platform.OS === 'ios' && appleAvailable && (
                  <View
                    style={{ marginBottom: 10, opacity: appleLoading ? 0.6 : 1 }}
                    pointerEvents={appleLoading ? 'none' : 'auto'}
                  >
                    <AppleAuthentication.AppleAuthenticationButton
                      key={isLogin ? 'apple-signin' : 'apple-continue'}
                      buttonType={
                        isLogin
                          ? AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN
                          : AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
                      }
                      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                      cornerRadius={16}
                      style={styles.appleBtn}
                      onPress={handleApplePress}
                    />
                  </View>
                )}

                {/* Google ile Giriş / Kayıt */}
                <TouchableOpacity
                  style={[styles.googleBtn, (googleLoading || !request) && { opacity: 0.7 }]}
                  onPress={handleGooglePress}
                  disabled={googleLoading}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                >
                  {googleLoading ? (
                    <ActivityIndicator color={AC.textPrimary} />
                  ) : (
                    <>
                      <View style={styles.googleIconBadge}>
                        <Ionicons name="logo-google" size={17} color="#EA4335" />
                      </View>
                      <Text style={styles.googleBtnText}>{t('auth.googleBtn')}</Text>
                    </>
                  )}
                </TouchableOpacity>

                <View style={styles.dividerRow}>
                  <View style={styles.dividerLine} />
                  <Text style={styles.dividerText}>{t('auth.orDivider')}</Text>
                  <View style={styles.dividerLine} />
                </View>

                <View style={styles.form}>
                  {!isLogin && (
                    <AuthField
                      label={t('auth.fullNameLabel')}
                      icon="person-outline"
                      placeholder={t('auth.fullNamePlaceholder')}
                      value={name}
                      onChangeText={(v) => {
                        setName(v);
                        setFormError(null);
                      }}
                      autoCapitalize="words"
                      textContentType="name"
                      autoComplete="name"
                      returnKeyType="next"
                      onSubmitEditing={() => emailRef.current?.focus()}
                    />
                  )}

                  <AuthField
                    ref={emailRef}
                    label={t('auth.emailLabel')}
                    icon="mail-outline"
                    placeholder={t('authFlow.emailPlaceholder')}
                    value={email}
                    onChangeText={(v) => {
                      setEmail(v);
                      setFormError(null);
                    }}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType={isLogin ? 'username' : 'emailAddress'}
                    autoComplete="email"
                    returnKeyType="next"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                  />

                  <AuthField
                    ref={passwordRef}
                    label={t('auth.passwordLabel')}
                    icon="lock-closed-outline"
                    secure
                    showLabel={t('authFlow.showPassword')}
                    hideLabel={t('authFlow.hidePassword')}
                    placeholder={isLogin ? t('authFlow.passwordPlaceholder') : t('authFlow.newPasswordPlaceholder')}
                    value={password}
                    onChangeText={(v) => {
                      setPassword(v);
                      setFormError(null);
                    }}
                    autoCapitalize="none"
                    textContentType={isLogin ? 'password' : 'newPassword'}
                    autoComplete={isLogin ? 'current-password' : 'new-password'}
                    returnKeyType={isLogin ? 'go' : 'next'}
                    onSubmitEditing={() => (isLogin ? handleInitialAuth() : confirmRef.current?.focus())}
                  />

                  {isLogin ? (
                    <TextLink
                      title={t('authFlow.forgotLink')}
                      onPress={() => {
                        haptic.select();
                        setFormError(null);
                        setStep('forgot');
                      }}
                      style={{ alignItems: 'flex-end', paddingVertical: 2, marginTop: -6 }}
                    />
                  ) : (
                    <>
                      <PasswordStrength
                        password={password}
                        rule={t('authFlow.passwordRule')}
                        labels={[t('authFlow.strengthWeak'), t('authFlow.strengthMedium'), t('authFlow.strengthStrong')]}
                      />
                      <AuthField
                        ref={confirmRef}
                        label={t('auth.passwordConfirmLabel')}
                        icon="shield-checkmark-outline"
                        secure
                        showLabel={t('authFlow.showPassword')}
                        hideLabel={t('authFlow.hidePassword')}
                        placeholder={t('authFlow.confirmPlaceholder')}
                        value={passwordConfirm}
                        onChangeText={(v) => {
                          setPasswordConfirm(v);
                          setFormError(null);
                        }}
                        error={
                          passwordConfirm.length > 0 && passwordConfirm !== password
                            ? t('auth.passMismatchDesc')
                            : null
                        }
                        autoCapitalize="none"
                        textContentType="newPassword"
                        autoComplete="new-password"
                        returnKeyType="done"
                      />

                      <View style={styles.checkboxRow}>
                        <TouchableOpacity
                          style={[styles.checkbox, agreedTerms && styles.checkboxActive]}
                          onPress={() => {
                            haptic.select();
                            setAgreedTerms(!agreedTerms);
                            setFormError(null);
                          }}
                          activeOpacity={0.8}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: agreedTerms }}
                        >
                          {agreedTerms && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                        </TouchableOpacity>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.checkboxText}>
                            <Text style={styles.legalLinkText} onPress={() => setLegalModal('terms')}>
                              {t('auth.termsLink')}
                            </Text>
                            {t('auth.andText')}
                            <Text style={styles.legalLinkText} onPress={() => setLegalModal('kvkk')}>
                              {t('auth.kvkkLink')}
                            </Text>
                            {t('auth.termsSuffix')}
                          </Text>
                        </View>
                      </View>
                    </>
                  )}

                  {formError ? <Notice tone="error" text={formError} /> : null}

                  <GradientButton
                    title={isLogin ? t('auth.loginBtn') : t('authFlow.sendCodeBtn')}
                    onPress={handleInitialAuth}
                    loading={loading}
                    icon={isLogin ? 'arrow-forward' : 'paper-plane-outline'}
                  />
                </View>
              </AuthCard>

              <View style={styles.secureRow}>
                <Ionicons name="lock-closed" size={12} color={AC.textMeta} />
                <Text style={styles.secureText}>{t('authFlow.secureNote')}</Text>
              </View>
            </FadeSlide>
          )}

          {step === 'verify' && (
            <VerifyCodePanel
              key={`verify-${verifyPurpose}-${normalizedEmail}`}
              email={normalizedEmail}
              icon={verifyPurpose === 'login' ? 'shield-checkmark-outline' : 'mail-unread-outline'}
              title={verifyPurpose === 'login' ? t('authFlow.verifyLoginTitle') : t('authFlow.verifyTitle')}
              subtitle={
                verifyPurpose === 'login'
                  ? t('authFlow.verifyLoginSub', { email: normalizedEmail })
                  : t('authFlow.verifySub', { email: normalizedEmail })
              }
              initialResendIn={verifyResendIn}
              onVerify={handleVerifyCode}
              onResend={handleResendCode}
              onBack={() => {
                setFormError(null);
                setStep('auth');
              }}
              backLabel={t('authFlow.changeEmail')}
            />
          )}

          {step === 'forgot' && (
            <ForgotPasswordFlow
              initialEmail={email}
              language={currentLang}
              onBack={() => {
                setIsLogin(true);
                setStep('auth');
              }}
              onSignedIn={async (token, user) => {
                await setAuth(token, user);
              }}
            />
          )}

          {step === 'goal' && (
            <FadeSlide>
              {justVerified ? (
                <View style={{ marginBottom: 16 }}>
                  <Notice tone="success" text={`${t('authFlow.verifiedTitle')} — ${t('authFlow.verifiedSub')}`} />
                </View>
              ) : null}
              <Text style={styles.stepBadge}>{t('auth.step1Badge')}</Text>
              <Text style={styles.wizardTitle}>{t('auth.step1Title')}</Text>
              <Text style={styles.wizardSub}>{t('auth.step1Sub')}</Text>

              <View style={{ gap: 12, marginTop: 20 }}>
                {GOAL_DEFS.map((g) => {
                  const active = selectedGoal === g.id;
                  return (
                    <TouchableOpacity
                      key={g.id}
                      style={[styles.goalCard, active && styles.goalCardActive]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setSelectedGoal(g.id);
                      }}
                    >
                      <View style={[styles.goalIconBox, active && styles.goalIconBoxActive]}>
                        <Ionicons
                          name={g.icon as any}
                          size={22}
                          color={active ? '#FFFFFF' : '#059669'}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.goalTitle, active && styles.goalTitleActive]}>
                          {t(`auth.goals.${g.id}.title`)}
                        </Text>
                        <Text style={styles.goalDesc}>{t(`auth.goals.${g.id}.desc`)}</Text>
                      </View>
                      {active && <Ionicons name="checkmark-circle" size={22} color="#059669" />}
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={{ flexDirection: 'row', gap: 12, marginTop: 28 }}>
                <TouchableOpacity
                  style={styles.backBtn}
                  onPress={() => resetToAuth(false)}
                >
                  <Text style={styles.backBtnText}>{t('auth.backBtn')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.submitBtn, { flex: 2 }]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setStep('biometrics');
                  }}
                >
                  <Text style={styles.submitBtnText}>{t('auth.continueBtn')}</Text>
                </TouchableOpacity>
              </View>
            </FadeSlide>
          )}

          {step === 'biometrics' && (
            <View>
              <Text style={styles.stepBadge}>{t('auth.step2Badge')}</Text>
              <Text style={styles.wizardTitle}>{t('auth.step2Title')}</Text>
              <Text style={styles.wizardSub}>{t('auth.step2Sub')}</Text>

              <View style={{ gap: 16, marginTop: 20 }}>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{t('auth.genderLabel')}</Text>
                  <View style={{ flexDirection: 'row', gap: 12, marginTop: 4 }}>
                    <TouchableOpacity
                      style={[styles.genderCard, gender === 'male' && styles.genderCardActive]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setGender('male');
                      }}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.genderIconBox,
                          gender === 'male' && styles.genderIconBoxActive,
                        ]}
                      >
                        <Ionicons
                          name="man"
                          size={22}
                          color={gender === 'male' ? '#FFFFFF' : '#0284C7'}
                        />
                      </View>
                      <View>
                        <Text
                          style={[
                            styles.genderTitle,
                            gender === 'male' && styles.genderTitleActive,
                          ]}
                        >
                          {t('auth.maleTitle')}
                        </Text>
                        <Text style={styles.genderSub}>BMR +5 kcal</Text>
                      </View>
                      <View style={{ marginLeft: 'auto' }}>
                        <Ionicons
                          name={gender === 'male' ? 'radio-button-on' : 'radio-button-off'}
                          size={20}
                          color={gender === 'male' ? '#059669' : '#D1D5DB'}
                        />
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.genderCard, gender === 'female' && styles.genderCardActive]}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setGender('female');
                      }}
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.genderIconBox,
                          gender === 'female' && styles.genderIconBoxActive,
                        ]}
                      >
                        <Ionicons
                          name="woman"
                          size={22}
                          color={gender === 'female' ? '#FFFFFF' : '#EC4899'}
                        />
                      </View>
                      <View>
                        <Text
                          style={[
                            styles.genderTitle,
                            gender === 'female' && styles.genderTitleActive,
                          ]}
                        >
                          {t('auth.femaleTitle')}
                        </Text>
                        <Text style={styles.genderSub}>BMR -161 kcal</Text>
                      </View>
                      <View style={{ marginLeft: 'auto' }}>
                        <Ionicons
                          name={gender === 'female' ? 'radio-button-on' : 'radio-button-off'}
                          size={20}
                          color={gender === 'female' ? '#059669' : '#D1D5DB'}
                        />
                      </View>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.inputGroup}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 4,
                    }}
                  >
                    <Text style={styles.inputLabel}>{t('auth.birthDateLabel')}</Text>
                    {calculatedAge && (
                      <View style={styles.ageBadge}>
                        <Ionicons name="gift-outline" size={12} color="#059669" />
                        <Text style={styles.ageBadgeText}>
                          {t('auth.ageBadge', { age: calculatedAge })}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <TextInput
                        style={[styles.input, { textAlign: 'center' }]}
                        placeholder={t('auth.dayPlaceholder')}
                        placeholderTextColor="#9CA3AF"
                        keyboardType="number-pad"
                        maxLength={2}
                        value={birthDay}
                        onChangeText={(txt) => {
                          setBirthDay(txt);
                          if (txt.length === 2) {
                            monthInputRef.current?.focus();
                          }
                        }}
                      />
                    </View>

                    <View style={{ flex: 1 }}>
                      <TextInput
                        ref={monthInputRef}
                        style={[styles.input, { textAlign: 'center' }]}
                        placeholder={t('auth.monthPlaceholder')}
                        placeholderTextColor="#9CA3AF"
                        keyboardType="number-pad"
                        maxLength={2}
                        value={birthMonth}
                        onChangeText={(txt) => {
                          setBirthMonth(txt);
                          if (txt.length === 2) {
                            yearInputRef.current?.focus();
                          }
                        }}
                      />
                    </View>

                    <View style={{ flex: 1.4 }}>
                      <TextInput
                        ref={yearInputRef}
                        style={[styles.input, { textAlign: 'center' }]}
                        placeholder={t('auth.yearPlaceholder')}
                        placeholderTextColor="#9CA3AF"
                        keyboardType="number-pad"
                        maxLength={4}
                        value={birthYear}
                        onChangeText={setBirthYear}
                      />
                    </View>
                  </View>
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{t('auth.heightLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('auth.heightPlaceholder')}
                    placeholderTextColor="#9CA3AF"
                    value={height}
                    onChangeText={setHeight}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{t('auth.weightLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('auth.weightPlaceholder')}
                    placeholderTextColor="#9CA3AF"
                    value={weight}
                    onChangeText={setWeight}
                    keyboardType="decimal-pad"
                    maxLength={5}
                  />
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 12, marginTop: 30 }}>
                <TouchableOpacity style={styles.backBtn} onPress={() => setStep('goal')}>
                  <Text style={styles.backBtnText}>{t('auth.backBtn')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    { flex: 2 },
                    (!height || !weight) && styles.submitBtnDisabled,
                  ]}
                  disabled={!height || !weight}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setStep('measurements');
                  }}
                >
                  <Text style={styles.submitBtnText}>{t('auth.goToMeasurementsBtn')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {step === 'measurements' && (
            <View>
              <Text style={styles.stepBadge}>{t('auth.step3Badge')}</Text>
              <Text style={styles.wizardTitle}>{t('auth.step3Title')}</Text>
              <Text style={styles.wizardSub}>{t('auth.step3Sub')}</Text>

              <View style={{ gap: 14, marginTop: 20 }}>
                <Text style={styles.subSectionTitle}>{t('auth.requiredMeasures')}</Text>

                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={[styles.inputGroup, { flex: 1 }]}>
                    <Text style={styles.inputLabel}>{t('auth.waistLabel')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={t('auth.waistPlaceholder')}
                      placeholderTextColor="#9CA3AF"
                      value={waistCm}
                      onChangeText={setWaistCm}
                      keyboardType="decimal-pad"
                      maxLength={5}
                    />
                  </View>
                  <View style={[styles.inputGroup, { flex: 1 }]}>
                    <Text style={styles.inputLabel}>{t('auth.armLabel')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={t('auth.armPlaceholder')}
                      placeholderTextColor="#9CA3AF"
                      value={armCm}
                      onChangeText={setArmCm}
                      keyboardType="decimal-pad"
                      maxLength={5}
                    />
                  </View>
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{t('auth.shoulderLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('auth.shoulderPlaceholder')}
                    placeholderTextColor="#9CA3AF"
                    value={shoulderCm}
                    onChangeText={setShoulderCm}
                    keyboardType="decimal-pad"
                    maxLength={5}
                  />
                </View>

                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={[styles.inputGroup, { flex: 1 }]}>
                    <Text style={styles.inputLabel}>{t('auth.rightLegLabel')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={t('auth.rightLegPlaceholder')}
                      placeholderTextColor="#9CA3AF"
                      value={rightLegCm}
                      onChangeText={setRightLegCm}
                      keyboardType="decimal-pad"
                      maxLength={5}
                    />
                  </View>
                  <View style={[styles.inputGroup, { flex: 1 }]}>
                    <Text style={styles.inputLabel}>{t('auth.leftLegLabel')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={t('auth.leftLegPlaceholder')}
                      placeholderTextColor="#9CA3AF"
                      value={leftLegCm}
                      onChangeText={setLeftLegCm}
                      keyboardType="decimal-pad"
                      maxLength={5}
                    />
                  </View>
                </View>

                <Text style={[styles.subSectionTitle, { marginTop: 6 }]}>
                  {t('auth.optionalMeasures')}
                </Text>

                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={[styles.inputGroup, { flex: 1 }]}>
                    <Text style={styles.inputLabel}>{t('auth.chestLabel')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={t('auth.optionalPlaceholder')}
                      placeholderTextColor="#9CA3AF"
                      value={chestCm}
                      onChangeText={setChestCm}
                      keyboardType="decimal-pad"
                      maxLength={5}
                    />
                  </View>
                  <View style={[styles.inputGroup, { flex: 1 }]}>
                    <Text style={styles.inputLabel}>{t('auth.hipLabel')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={t('auth.optionalPlaceholder')}
                      placeholderTextColor="#9CA3AF"
                      value={hipCm}
                      onChangeText={setHipCm}
                      keyboardType="decimal-pad"
                      maxLength={5}
                    />
                  </View>
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 12, marginTop: 24 }}>
                <TouchableOpacity style={styles.backBtn} onPress={() => setStep('biometrics')}>
                  <Text style={styles.backBtnText}>{t('auth.backBtn')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.submitBtn, { flex: 2 }]}
                  onPress={handleMeasurementsSubmit}
                >
                  <Text style={styles.submitBtnText}>{t('auth.continueBtn')}</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.skipBtn}
                onPress={() => {
                  Haptics.selectionAsync();
                  setStep('activity');
                }}
              >
                <Text style={styles.skipBtnText}>{t('auth.skipMeasurementsBtn')}</Text>
                <Ionicons name="arrow-forward" size={14} color="#6B7280" />
              </TouchableOpacity>
            </View>
          )}

          {step === 'activity' && (
            <View>
              <Text style={styles.stepBadge}>{t('auth.step4Badge')}</Text>
              <Text style={styles.wizardTitle}>{t('auth.step4Title')}</Text>
              <Text style={styles.wizardSub}>{t('auth.step4Sub')}</Text>

              <View style={{ gap: 16, marginTop: 20 }}>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{t('auth.workoutDaysLabel')}</Text>
                  <View style={styles.frequencyRow}>
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((num) => {
                      const active = workoutDays === num;
                      return (
                        <TouchableOpacity
                          key={num}
                          style={[styles.freqBtn, active && styles.freqBtnActive]}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setWorkoutDays(num);
                          }}
                        >
                          <Text style={[styles.freqBtnText, active && styles.freqBtnTextActive]}>
                            {num}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{t('auth.workoutHoursLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('auth.workoutHoursPlaceholder')}
                    placeholderTextColor="#9CA3AF"
                    value={workoutHours}
                    onChangeText={setWorkoutHours}
                    keyboardType="decimal-pad"
                    maxLength={4}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{t('auth.occupationLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('auth.occupationPlaceholder')}
                    placeholderTextColor="#9CA3AF"
                    value={occupation}
                    onChangeText={setOccupation}
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{t('auth.workActivityLabel')}</Text>
                  <View style={{ gap: 8, marginTop: 4 }}>
                    {(
                      [
                        { id: 'sedentary', icon: 'laptop-outline' },
                        { id: 'light', icon: 'walk-outline' },
                        { id: 'moderate', icon: 'bicycle-outline' },
                        { id: 'heavy', icon: 'barbell-outline' },
                      ] as const
                    ).map((lvl) => {
                      const active = workActivityLevel === lvl.id;
                      return (
                        <TouchableOpacity
                          key={lvl.id}
                          style={[styles.activityCard, active && styles.activityCardActive]}
                          onPress={() => {
                            Haptics.selectionAsync();
                            setWorkActivityLevel(lvl.id);
                          }}
                        >
                          <Ionicons
                            name={lvl.icon as any}
                            size={20}
                            color={active ? '#059669' : '#6B7280'}
                          />
                          <View style={{ flex: 1, marginLeft: 8 }}>
                            <Text
                              style={[
                                styles.activityCardTitle,
                                active && styles.activityCardTitleActive,
                              ]}
                            >
                              {t(`auth.activities.${lvl.id}.title`)}
                            </Text>
                            <Text style={styles.activityCardDesc}>
                              {t(`auth.activities.${lvl.id}.desc`)}
                            </Text>
                          </View>
                          <Ionicons
                            name={active ? 'radio-button-on' : 'radio-button-off'}
                            size={18}
                            color={active ? '#059669' : '#D1D5DB'}
                          />
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 12, marginTop: 26 }}>
                <TouchableOpacity style={styles.backBtn} onPress={() => setStep('measurements')}>
                  <Text style={styles.backBtnText}>{t('auth.backBtn')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.submitBtn, { flex: 2 }]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setStep('health');
                  }}
                >
                  <Text style={styles.submitBtnText}>{t('auth.goToHealthBtn')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {step === 'health' && (
            <View>
              <Text style={styles.stepBadge}>{t('auth.step5Badge')}</Text>
              <Text style={styles.wizardTitle}>{t('auth.step5Title')}</Text>
              <Text style={styles.wizardSub}>{t('auth.step5Sub')}</Text>

              <View style={styles.healthWarningBox}>
                <Ionicons name="shield-checkmark" size={18} color="#059669" />
                <Text style={styles.healthWarningText}>{t('auth.healthWarningText')}</Text>
              </View>

              <View style={{ marginTop: 18 }}>
                <Text style={styles.inputLabel}>{t('auth.selectConditionsLabel')}</Text>

                <View style={styles.diseaseGrid}>
                  {CONDITION_DEFS.map((cond) => {
                    const isSelected = selectedConditions.includes(cond.trLabel);
                    return (
                      <TouchableOpacity
                        key={cond.id}
                        style={[styles.diseaseCard, isSelected && styles.diseaseCardSelected]}
                        onPress={() => toggleCondition(cond.trLabel)}
                        activeOpacity={0.7}
                      >
                        <Ionicons
                          name={cond.icon as any}
                          size={18}
                          color={isSelected ? '#059669' : '#6B7280'}
                        />
                        <Text
                          style={[
                            styles.diseaseCardText,
                            isSelected && styles.diseaseCardTextSelected,
                          ]}
                        >
                          {t(`auth.conditions.${cond.id}`)}
                        </Text>
                        <View style={{ marginLeft: 'auto' }}>
                          <Ionicons
                            name={isSelected ? 'checkbox' : 'square-outline'}
                            size={18}
                            color={isSelected ? '#059669' : '#D1D5DB'}
                          />
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={[styles.inputGroup, { marginTop: 16 }]}>
                  <Text style={styles.inputLabel}>{t('auth.allergiesLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('auth.allergiesPlaceholder')}
                    placeholderTextColor="#9CA3AF"
                    value={allergies}
                    onChangeText={setAllergies}
                    autoCapitalize="none"
                  />
                  <Text style={styles.allergyHint}>{t('auth.allergiesHint')}</Text>
                </View>

                <View style={[styles.inputGroup, { marginTop: 16 }]}>
                  <Text style={styles.inputLabel}>{t('auth.customConditionLabel')}</Text>
                  <TextInput
                    style={[styles.input, { height: 75, textAlignVertical: 'top' }]}
                    placeholder={t('auth.customConditionPlaceholder')}
                    placeholderTextColor="#9CA3AF"
                    value={customCondition}
                    onChangeText={setCustomCondition}
                    multiline
                  />
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 12, marginTop: 26 }}>
                <TouchableOpacity style={styles.backBtn} onPress={() => setStep('activity')}>
                  <Text style={styles.backBtnText}>{t('auth.backBtn')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.submitBtn, { flex: 2 }]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setStep('lifestyle');
                  }}
                >
                  <Text style={styles.submitBtnText}>{t('auth.goToLifestyleBtn')}</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.skipBtn}
                onPress={() => {
                  Haptics.selectionAsync();
                  setSelectedConditions([]);
                  setCustomCondition('');
                  setAllergies('');
                  setStep('lifestyle');
                }}
              >
                <Text style={styles.skipBtnText}>{t('auth.skipHealthBtn')}</Text>
                <Ionicons name="arrow-forward" size={14} color="#6B7280" />
              </TouchableOpacity>
            </View>
          )}

          {step === 'lifestyle' && (
            <View>
              <Text style={styles.stepBadge}>{t('auth.step6Badge')}</Text>
              <Text style={styles.wizardTitle}>{t('auth.step6Title')}</Text>
              <Text style={styles.wizardSub}>{t('auth.step6Sub')}</Text>

              <View style={{ gap: 18, marginTop: 24 }}>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{t('auth.dislikedLabel')}</Text>
                  <TextInput
                    style={[styles.input, { height: 80, textAlignVertical: 'top' }]}
                    placeholder={t('auth.dislikedPlaceholder')}
                    placeholderTextColor="#9CA3AF"
                    value={dislikedFoods}
                    onChangeText={setDislikedFoods}
                    multiline
                  />
                </View>

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{t('auth.budgetLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('auth.budgetPlaceholder')}
                    placeholderTextColor="#9CA3AF"
                    value={budget}
                    onChangeText={setBudget}
                    keyboardType="number-pad"
                  />
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 12, marginTop: 32 }}>
                <TouchableOpacity style={styles.backBtn} onPress={() => setStep('health')}>
                  <Text style={styles.backBtnText}>{t('auth.backBtn')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.submitBtn, { flex: 2 }, loading && styles.submitBtnDisabled]}
                  onPress={handleCompleteRegistration}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.submitBtnText}>{t('auth.calculatePlanBtn')}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* 📜 YASAL METİNLER MODALI */}
      <Modal
        visible={legalModal !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setLegalModal(null)}
      >
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {legalModal === 'terms' ? t('auth.modalTermsTitle') : t('auth.modalKvkkTitle')}
            </Text>
            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setLegalModal(null)}>
              <Ionicons name="close" size={24} color="#374151" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
            {currentLang === 'en' ? (
              legalModal === 'terms' ? (
                <View>
                  <Text style={styles.docHeading}>TERMS OF USE</Text>
                  <Text style={styles.docDate}>Last Updated: September 12, 2026</Text>
                  <Text style={styles.docSubHeading}>1. Medical Disclaimer</Text>
                  <Text style={styles.docParagraph}>
                    DietCo is an AI-powered nutrition and lifestyle coaching software. No content constitutes medical diagnosis, treatment, or professional medical/dietitian advice.
                  </Text>
                </View>
              ) : (
                <View>
                  <Text style={styles.docHeading}>PRIVACY & DATA PROTECTION POLICY</Text>
                  <Text style={styles.docParagraph}>
                    Your physical and dietary data is processed solely with your explicit consent to provide personalized calorie targets, meal plans, and AI coaching feedback.
                  </Text>
                </View>
              )
            ) : legalModal === 'terms' ? (
              <View>
                <Text style={styles.docHeading}>KULLANIM KOŞULLARI (TERMS OF USE)</Text>
                <Text style={styles.docDate}>Son Güncelleme Tarihi: 12 Eylül 2026</Text>
                <Text style={styles.docSubHeading}>1. Tıbbi Uyarı ve Sağlık Sorumluluk Reddi</Text>
                <Text style={styles.docParagraph}>
                  DietCo, yapay zeka tabanlı bir diyet ve yaşam koçluğu yazılımıdır. Uygulama kapsamında sunulan hiçbir içerik tıbbi teşhis veya tedavi yerine geçmez.
                </Text>
              </View>
            ) : (
              <View>
                <Text style={styles.docHeading}>KVKK VE GİZLİLİK AYDINLATMA METNİ</Text>
                <Text style={styles.docParagraph}>
                  Kilo, boy ve beslenme verileriniz yalnızca size kişiselleştirilmiş kalori ve besin analizi sunulabilmesi amacıyla açık rızanıza dayanarak işlenir.
                </Text>
              </View>
            )}
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity
              style={styles.modalAcceptBtn}
              onPress={() => {
                try {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                } catch (_) {}
                setAgreedTerms(true);
                setLegalModal(null);
              }}
            >
              <Text style={styles.modalAcceptBtnText}>{t('auth.modalAcceptBtn')}</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F6FAF8' },
  container: { flex: 1, backgroundColor: 'transparent' },
  scrollContent: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 36, flexGrow: 1 },

  /* Üst satır: marka + dil seçici (HomeScreen topRow ile aynı) */
  langRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 22 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandRing: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5EAE8',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#0B172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  brandLogo: { width: 36, height: 36 },
  brandName: { fontSize: 18, fontWeight: '800', letterSpacing: -0.4, color: '#0B172A' },
  langSwitch: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5EAE8',
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  langChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  langChipActive: { backgroundColor: '#D1FAE5' },
  langFlag: { fontSize: 13 },
  langCode: { fontSize: 12, fontWeight: '700', color: '#64748B', letterSpacing: 0.4 },
  langCodeActive: { color: '#047857' },

  header: { marginBottom: 18 },
  iconCircle: { width: 90, height: 90, borderRadius: 36, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center', marginBottom: 12, overflow: 'hidden' },
  logoImage: { width: 80, height: 80 },
  brandTitle: { fontSize: 28, fontWeight: '800', letterSpacing: -0.7, color: '#0B172A' },
  brandSubtitle: { fontSize: 14.5, color: '#475569', marginTop: 6, lineHeight: 21, fontWeight: '500' },

  appleBtn: {
    width: '100%',
    height: 52,
  },
  allergyHint: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 6,
    lineHeight: 16,
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E5EAE8',
    borderRadius: 16,
    minHeight: 52,
    gap: 10,
  },
  googleIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0B172A',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E5EAE8',
  },
  dividerText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.3,
  },

  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5EAE8',
    borderRadius: 999,
    padding: 4,
    marginBottom: 16,
  },
  tabBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 999 },
  tabBtnActive: { backgroundColor: '#D1FAE5' },
  tabBtnText: { fontSize: 13.5, fontWeight: '700', color: '#64748B' },
  tabBtnTextActive: { color: '#047857', fontWeight: '800' },
  form: { gap: 16 },
  inputGroup: { gap: 7 },
  inputLabel: { fontSize: 11, fontWeight: '800', color: '#64748B', letterSpacing: 0.9 },
  input: {
    backgroundColor: '#F8FBFA',
    borderWidth: 1.5,
    borderColor: '#E5EAE8',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 14 : 10,
    fontSize: 15,
    color: '#0B172A',
    fontWeight: '500',
  },
  checkboxRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 2 },
  checkbox: { width: 22, height: 22, borderRadius: 7, borderWidth: 2, borderColor: '#CBD5E1', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkboxActive: { backgroundColor: '#059669', borderColor: '#059669' },
  checkboxText: { fontSize: 12.5, color: '#475569', flex: 1, lineHeight: 19 },
  legalLinkText: { fontWeight: '800', color: '#059669' },
  submitBtn: {
    backgroundColor: '#059669',
    borderRadius: 18,
    minHeight: 54,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 5,
  },
  submitBtnDisabled: { backgroundColor: '#94A3B8', shadowOpacity: 0 },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
  backBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E5EAE8',
    borderRadius: 18,
    minHeight: 54,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnText: { color: '#374151', fontSize: 14.5, fontWeight: '700' },
  secureRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 18 },
  secureText: { fontSize: 12, color: '#64748B', fontWeight: '600' },

  stepBadge: {
    alignSelf: 'flex-start',
    fontSize: 10.5,
    fontWeight: '800',
    color: '#047857',
    letterSpacing: 1,
    marginBottom: 10,
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  wizardTitle: { fontSize: 25, fontWeight: '800', letterSpacing: -0.6, color: '#0B172A' },
  wizardSub: { fontSize: 14, color: '#475569', marginTop: 6, lineHeight: 21, fontWeight: '500' },
  subSectionTitle: { fontSize: 11, fontWeight: '800', color: '#059669', letterSpacing: 0.8, marginTop: 4 },

  goalCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#E5EAE8', shadowColor: '#0B172A', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.05, shadowRadius: 16, elevation: 2, borderRadius: 22, padding: 16, gap: 14 },
  goalCardActive: { borderColor: '#34D399', backgroundColor: '#F0FDF7' },
  goalIconBox: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' },
  goalIconBoxActive: { backgroundColor: '#059669' },
  goalTitle: { fontSize: 15.5, fontWeight: '800', color: '#0B172A' },
  goalTitleActive: { color: '#047857' },
  goalDesc: { fontSize: 12.5, color: '#64748B', marginTop: 2, lineHeight: 17 },

  genderCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E5EAE8',
    borderRadius: 20,
    padding: 12,
    gap: 10,
  },
  genderCardActive: {
    borderColor: '#34D399',
    backgroundColor: '#F0FDF7',
  },
  genderIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  genderIconBoxActive: {
    backgroundColor: '#059669',
  },
  genderTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111827',
  },
  genderTitleActive: {
    color: '#059669',
  },
  genderSub: {
    fontSize: 10.5,
    color: '#6B7280',
    fontWeight: '600',
  },

  ageBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, borderWidth: 1, borderColor: '#A7F3D0' },
  ageBadgeText: { fontSize: 11, fontWeight: '800', color: '#059669' },

  skipBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12, gap: 6, marginTop: 4 },
  skipBtnText: { fontSize: 13, fontWeight: '700', color: '#6B7280', textDecorationLine: 'underline' },

  frequencyRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  freqBtn: { width: 38, height: 42, borderRadius: 13, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#E5EAE8', alignItems: 'center', justifyContent: 'center' },
  freqBtnActive: { borderColor: '#059669', backgroundColor: '#059669' },
  freqBtnText: { fontSize: 13, fontWeight: '800', color: '#4B5563' },
  freqBtnTextActive: { color: '#FFFFFF' },

  activityCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#E5EAE8', borderRadius: 18, padding: 13 },
  activityCardActive: { borderColor: '#34D399', backgroundColor: '#F0FDF7' },
  activityCardTitle: { fontSize: 13, fontWeight: '700', color: '#111827' },
  activityCardTitleActive: { color: '#059669', fontWeight: '800' },
  activityCardDesc: { fontSize: 11, color: '#6B7280', marginTop: 1 },

  healthWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 14,
    padding: 12,
    marginTop: 14,
  },
  healthWarningText: {
    fontSize: 12,
    color: '#065F46',
    fontWeight: '600',
    lineHeight: 16,
    flex: 1,
  },

  diseaseGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 10,
  },
  diseaseCard: {
    width: '48.4%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 14,
  },
  diseaseCardSelected: {
    backgroundColor: '#F0FDF4',
    borderColor: '#059669',
  },
  diseaseCardText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    flex: 1,
  },
  diseaseCardTextSelected: {
    color: '#059669',
    fontWeight: '800',
  },

  cinematicContainer: { flex: 1, backgroundColor: '#0F172A', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 30 },
  cinematicCenter: { alignItems: 'center', width: '100%' },
  aiCoreGlow: { width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(5, 150, 105, 0.25)', alignItems: 'center', justifyContent: 'center', marginBottom: 28 },
  aiCoreInner: { width: 84, height: 84, borderRadius: 42, backgroundColor: '#059669', alignItems: 'center', justifyContent: 'center', shadowColor: '#059669', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.8, shadowRadius: 20 },
  cinematicTitle: { fontSize: 24, fontWeight: '900', color: '#FFFFFF', letterSpacing: 1 },
  cinematicSubtitle: { fontSize: 13, color: '#94A3B8', marginTop: 10, textAlign: 'center', lineHeight: 19, minHeight: 40, paddingHorizontal: 10 },
  cinematicProgressTrack: { width: '80%', height: 6, backgroundColor: '#1E293B', borderRadius: 3, marginTop: 24, overflow: 'hidden' },
  cinematicProgressBar: { height: '100%', backgroundColor: '#10B981', borderRadius: 3 },

  modalContainer: { flex: 1, backgroundColor: '#FFFFFF' },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#111827' },
  modalCloseBtn: { padding: 4 },
  modalScroll: { flex: 1 },
  modalScrollContent: { paddingHorizontal: 20, paddingVertical: 20 },
  modalFooter: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  modalAcceptBtn: {
    backgroundColor: '#059669',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  modalAcceptBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },

  docHeading: { fontSize: 18, fontWeight: '900', color: '#111827', marginBottom: 6, textAlign: 'center' },
  docDate: { fontSize: 12, color: '#6B7280', textAlign: 'center', marginBottom: 16, fontWeight: '600' },
  docSubHeading: { fontSize: 14, fontWeight: '800', color: '#059669', marginTop: 16, marginBottom: 6 },
  docParagraph: { fontSize: 13, color: '#4B5563', lineHeight: 20, marginBottom: 8 },
});

export default AuthScreen;