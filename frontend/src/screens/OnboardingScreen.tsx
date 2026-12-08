import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useUserStore } from '../store/userStore';
import { api } from '../api/client';
import i18n, { AppLanguage } from '../i18n';

const ONBOARDING_TR = {
  onboarding: {
    stepCounter: 'ADIM {{step}} / 4',
    backBtn: 'Geri',
    continueBtn: 'Devam Et',
    step1Eyebrow: 'KİŞİSELLEŞTİRME',
    step1Title: 'Hedefinizi Belirleyin',
    step1Sub: 'DietCo Yapay Zekası kalori, makro ve antrenman yükünüzü bu amaca göre kurgular.',
    mainGoalLabel: 'ANA HEDEFİNİZ',
    genderLabel: 'BİYOLOJİK CİNSİYET',
    maleLabel: 'Erkek',
    femaleLabel: 'Kadın',
    step2Eyebrow: 'FİZİKSEL PROFİL',
    step2Title: 'Kişisel Bilgileriniz',
    step2Sub:
      'Doğum tarihiniz sayesinde yaşınız her yıl otomatik güncellenir ve AI metabolizma hızınızı hatasız hesaplar.',
    birthDateLabel: 'DOĞUM TARİHİ (YYYY-AA-GG)',
    ageBadge: '{{age}} Yaşında',
    birthDatePlaceholder: 'Örn: 2001-05-14',
    heightLabel: 'BOYUNUZ (CM)',
    heightPlaceholder: 'Örn: 180',
    weightLabel: 'ŞU ANKİ KİLO (KG)',
    weightPlaceholder: 'Örn: 76.5',
    targetWeightLabel: 'HEDEF KİLO (KG)',
    targetWeightPlaceholder: 'Örn: 72.0',
    goToMeasurementsBtn: 'Vücut Ölçülerine Geç',
    step3Eyebrow: 'HASSAS TAKİP',
    step3Title: 'Vücut Ölçüleriniz',
    step3Sub:
      'Kas gelişimi ve incelmenizi santim santim takip edebilmek için mezura ölçülerinizi girin.',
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
    optionalMeasures: 'İSTEĞE BAĞLI ÖLÇÜLER (CM)',
    chestLabel: 'GÖĞÜS ÇEVRESİ',
    hipLabel: 'KALÇA ÇEVRESİ',
    optionalPlaceholder: 'Opsiyonel',
    goToActivityBtn: 'Aktiviteye Geç',
    skipMeasurementsBtn: 'Ölçülerimi bilmiyorum, şimdilik atla',
    step4Eyebrow: 'YAŞAM TARZI',
    step4Title: 'Günlük Aktivite Düzeyi',
    step4Sub:
      'Spor temposu ve mesleğinizdeki hareketlilik kalori yakım katsayınızı doğrudan belirler.',
    workoutDaysLabel: 'HAFTADA KAÇ GÜN SPOR YAPIYORSUNUZ?',
    workoutHoursLabel: 'GÜNLÜK ORTALAMA ANTRENMAN SÜRESİ (SAAT)',
    workoutHoursPlaceholder: 'Örn: 1.5',
    occupationLabel: 'MESLEĞİNİZ / GÜNDELİK UĞRAŞINIZ',
    occupationPlaceholder: 'Örn: Yazılımcı, Eczacı, Kurye, Antrenör...',
    workActivityLabel: 'İŞ YERİNDEKİ HAREKETLİLİK SEVİYESİ',
    startPlanBtn: 'DietCo AI Planımı Başlat',
    goals: {
      weight_loss: {
        label: 'Kilo Vermek & Yağ Yakımı',
        desc: 'Kalori açığı ve yüksek metabolik tempo',
      },
      muscle_gain: {
        label: 'Kas Kazanımı & Hacim',
        desc: 'Hipertrofi odaklı protein ve kalori fazlası',
      },
      maintenance: {
        label: 'Formu Korumak & Sıkılaşma',
        desc: 'Dengeli makrolar ve sürdürülebilir kondisyon',
      },
    },
    activities: {
      sedentary: {
        title: 'Masa Başı / Hareketsiz',
        desc: 'Günün çoğunda oturarak (Ofis, Yazılım)',
      },
      light: {
        title: 'Hafif Hareketli',
        desc: 'Ara sıra ayakta ve yürüme (Öğretmen, Eczacı)',
      },
      moderate: {
        title: 'Orta / Yüksek Hareketli',
        desc: 'Sürekli tempolu hareket (Garson, Kurye, Saha)',
      },
      heavy: {
        title: 'Ağır Fiziksel Emek',
        desc: 'Sürekli bedensel güç ve yük (İnşaat, Ağır Sanayi)',
      },
    },
  },
};

const ONBOARDING_EN = {
  onboarding: {
    stepCounter: 'STEP {{step}} / 4',
    backBtn: 'Back',
    continueBtn: 'Continue',
    step1Eyebrow: 'PERSONALIZATION',
    step1Title: 'Set Your Goal',
    step1Sub: 'DietCo AI structures your calorie, macro, and workout load around this objective.',
    mainGoalLabel: 'YOUR PRIMARY GOAL',
    genderLabel: 'BIOLOGICAL SEX',
    maleLabel: 'Male',
    femaleLabel: 'Female',
    step2Eyebrow: 'PHYSICAL PROFILE',
    step2Title: 'Personal Details',
    step2Sub:
      'Your birth date keeps your age updated automatically every year so AI calculates your metabolic rate accurately.',
    birthDateLabel: 'DATE OF BIRTH (YYYY-MM-DD)',
    ageBadge: '{{age}} Years Old',
    birthDatePlaceholder: 'e.g. 2001-05-14',
    heightLabel: 'YOUR HEIGHT (CM)',
    heightPlaceholder: 'e.g. 180',
    weightLabel: 'CURRENT WEIGHT (KG)',
    weightPlaceholder: 'e.g. 76.5',
    targetWeightLabel: 'TARGET WEIGHT (KG)',
    targetWeightPlaceholder: 'e.g. 72.0',
    goToMeasurementsBtn: 'Next: Body Measurements',
    step3Eyebrow: 'PRECISION TRACKING',
    step3Title: 'Body Measurements',
    step3Sub:
      'Enter your tape measurements to track muscle growth and leaning out centimeter by centimeter.',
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
    goToActivityBtn: 'Next: Activity',
    skipMeasurementsBtn: "I don't know my measurements, skip for now",
    step4Eyebrow: 'LIFESTYLE',
    step4Title: 'Daily Activity Level',
    step4Sub:
      'Your workout pace and daily movement at work directly determine your energy burn multiplier.',
    workoutDaysLabel: 'HOW MANY DAYS A WEEK DO YOU WORK OUT?',
    workoutHoursLabel: 'AVERAGE DAILY WORKOUT DURATION (HOURS)',
    workoutHoursPlaceholder: 'e.g. 1.5',
    occupationLabel: 'OCCUPATION / DAILY PROFESSION',
    occupationPlaceholder: 'e.g. Software Engineer, Pharmacist, Courier, Coach...',
    workActivityLabel: 'WORKPLACE ACTIVITY LEVEL',
    startPlanBtn: 'Start My DietCo AI Plan',
    goals: {
      weight_loss: {
        label: 'Lose Weight & Burn Fat',
        desc: 'Calorie deficit and high metabolic tempo',
      },
      muscle_gain: {
        label: 'Build Muscle & Volume',
        desc: 'Hypertrophy-focused protein and calorie surplus',
      },
      maintenance: {
        label: 'Maintain Form & Tone Up',
        desc: 'Balanced macros and sustainable conditioning',
      },
    },
    activities: {
      sedentary: {
        title: 'Desk / Sedentary',
        desc: 'Seated for most of the day (Office, Software)',
      },
      light: {
        title: 'Lightly Active',
        desc: 'Occasionally standing and walking (Teacher, Pharmacist)',
      },
      moderate: {
        title: 'Moderate / Highly Active',
        desc: 'Continuous paced movement (Server, Courier, Field)',
      },
      heavy: {
        title: 'Heavy Physical Labor',
        desc: 'Continuous physical strength and load (Construction, Industry)',
      },
    },
  },
};

try {
  i18n.addResourceBundle('tr', 'translation', ONBOARDING_TR, true, true);
  i18n.addResourceBundle('en', 'translation', ONBOARDING_EN, true, true);
} catch (_) {}

export const OnboardingScreen = ({ navigation }: any) => {
  const { t, i18n: i18nInstance } = useTranslation();
  const currentLang: AppLanguage = i18nInstance.language?.startsWith('en') ? 'en' : 'tr';

  const user = useUserStore((state: any) => state.user);
  const setUser = useUserStore((state: any) => state.setUser);

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);

  const [formData, setFormData] = useState({
    goal: 'muscle_gain',
    gender: 'male',
    birth_date: '2001-05-14',
    height: '',
    weight: '',
    target_weight: '',
    waist_cm: '',
    arm_cm: '',
    shoulder_cm: '',
    right_leg_cm: '',
    left_leg_cm: '',
    chest_cm: '',
    hip_cm: '',
    workout_days_per_week: 4,
    workout_hours_per_day: '1.0',
    occupation: '',
    work_activity_level: 'sedentary',
  });

  const updateField = (key: string, value: any) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const getCalculatedAge = () => {
    if (!formData.birth_date || formData.birth_date.length < 4) return null;
    const birth = new Date(formData.birth_date);
    if (isNaN(birth.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return age > 0 ? age : null;
  };

  const calculatedAge = getCalculatedAge();

  const handleComplete = async () => {
    try {
      setLoading(true);

      const payload = {
        userId: user?.id,
        goal: formData.goal,
        gender: formData.gender,
        birth_date: formData.birth_date || null,
        height: parseFloat(formData.height) || user?.height || 180,
        weight: parseFloat(formData.weight) || user?.weight || 75,
        target_weight: parseFloat(formData.target_weight) || null,
        waist_cm: parseFloat(formData.waist_cm) || null,
        arm_cm: parseFloat(formData.arm_cm) || null,
        shoulder_cm: parseFloat(formData.shoulder_cm) || null,
        right_leg_cm: parseFloat(formData.right_leg_cm) || null,
        left_leg_cm: parseFloat(formData.left_leg_cm) || null,
        chest_cm: parseFloat(formData.chest_cm) || null,
        hip_cm: parseFloat(formData.hip_cm) || null,
        workout_days_per_week: formData.workout_days_per_week,
        workout_hours_per_day: parseFloat(formData.workout_hours_per_day) || 1.0,
        occupation: formData.occupation || null,
        work_activity_level: formData.work_activity_level,
        language: currentLang,
      };

      const res = await api.post('/api/onboarding/complete', payload);

      if (res.data.success) {
        if (setUser) {
          setUser({
            ...user,
            ...payload,
            is_onboarded: true,
          });
        }
      } else {
        if (setUser) {
          setUser({
            ...user,
            ...payload,
            is_onboarded: true,
          });
        }
      }
    } catch (e: any) {
      console.log('Onboarding kayıt uyarısı:', e?.message);
      if (setUser) {
        setUser({
          ...user,
          ...formData,
          is_onboarded: true,
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
      {/* Üst İlerleme Çubuğu */}
      <View style={styles.topProgressContainer}>
        <View style={styles.stepIndicatorRow}>
          {[1, 2, 3, 4].map((i) => (
            <View
              key={i}
              style={[
                styles.stepSegment,
                i <= step ? styles.stepSegmentActive : styles.stepSegmentInactive,
              ]}
            />
          ))}
        </View>
        <Text style={styles.stepCounterText}>{t('onboarding.stepCounter', { step })}</Text>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ========================================================================= */}
        {/* ADIM 1: HEDEF VE CİNSİYET */}
        {/* ========================================================================= */}
        {step === 1 && (
          <View>
            <View style={styles.headerBox}>
              <Text style={styles.subHeader}>{t('onboarding.step1Eyebrow')}</Text>
              <Text style={styles.title}>{t('onboarding.step1Title')}</Text>
              <Text style={styles.subtitle}>{t('onboarding.step1Sub')}</Text>
            </View>

            <Text style={styles.sectionLabel}>{t('onboarding.mainGoalLabel')}</Text>
            {(
              [
                { id: 'weight_loss', icon: 'flame-outline' },
                { id: 'muscle_gain', icon: 'barbell-outline' },
                { id: 'maintenance', icon: 'fitness-outline' },
              ] as const
            ).map((item) => {
              const selected = formData.goal === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.optionCard, selected && styles.optionCardSelected]}
                  onPress={() => updateField('goal', item.id)}
                  activeOpacity={0.8}
                >
                  <View style={[styles.cardIconBox, selected && styles.cardIconBoxSelected]}>
                    <Ionicons
                      name={item.icon as any}
                      size={22}
                      color={selected ? '#10B981' : '#64748B'}
                    />
                  </View>
                  <View style={styles.cardContent}>
                    <Text style={[styles.cardTitle, selected && styles.cardTitleSelected]}>
                      {t(`onboarding.goals.${item.id}.label`)}
                    </Text>
                    <Text style={styles.cardDesc}>{t(`onboarding.goals.${item.id}.desc`)}</Text>
                  </View>
                  <Ionicons
                    name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={selected ? '#10B981' : '#CBD5E1'}
                  />
                </TouchableOpacity>
              );
            })}

            <Text style={[styles.sectionLabel, { marginTop: 18 }]}>
              {t('onboarding.genderLabel')}
            </Text>
            <View style={styles.genderRow}>
              {[
                { id: 'male', label: t('onboarding.maleLabel'), icon: 'male-outline' },
                { id: 'female', label: t('onboarding.femaleLabel'), icon: 'female-outline' },
              ].map((g) => {
                const selected = formData.gender === g.id;
                return (
                  <TouchableOpacity
                    key={g.id}
                    style={[styles.genderCard, selected && styles.genderCardSelected]}
                    onPress={() => updateField('gender', g.id)}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={g.icon as any}
                      size={24}
                      color={selected ? '#10B981' : '#64748B'}
                    />
                    <Text style={[styles.genderLabel, selected && styles.genderLabelSelected]}>
                      {g.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => setStep(2)}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryButtonText}>{t('onboarding.continueBtn')}</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        )}

        {/* ========================================================================= */}
        {/* ADIM 2: DOĞUM TARİHİ, BOY, KİLO, HEDEF KİLO */}
        {/* ========================================================================= */}
        {step === 2 && (
          <View>
            <View style={styles.headerBox}>
              <Text style={styles.subHeader}>{t('onboarding.step2Eyebrow')}</Text>
              <Text style={styles.title}>{t('onboarding.step2Title')}</Text>
              <Text style={styles.subtitle}>{t('onboarding.step2Sub')}</Text>
            </View>

            <View style={styles.inputGroup}>
              <View style={styles.inputHeaderRow}>
                <Text style={styles.inputLabel}>{t('onboarding.birthDateLabel')}</Text>
                {calculatedAge && (
                  <View style={styles.badgeSuccess}>
                    <Ionicons name="gift-outline" size={12} color="#10B981" />
                    <Text style={styles.badgeSuccessText}>
                      {t('onboarding.ageBadge', { age: calculatedAge })}
                    </Text>
                  </View>
                )}
              </View>
              <TextInput
                style={styles.textInput}
                placeholder={t('onboarding.birthDatePlaceholder')}
                placeholderTextColor="#94A3B8"
                value={formData.birth_date}
                onChangeText={(txt) => updateField('birth_date', txt)}
                maxLength={10}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>{t('onboarding.heightLabel')}</Text>
              <TextInput
                style={styles.textInput}
                placeholder={t('onboarding.heightPlaceholder')}
                placeholderTextColor="#94A3B8"
                keyboardType="numeric"
                value={formData.height}
                onChangeText={(txt) => updateField('height', txt)}
                maxLength={3}
              />
            </View>

            <View style={styles.dualRow}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>{t('onboarding.weightLabel')}</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder={t('onboarding.weightPlaceholder')}
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  value={formData.weight}
                  onChangeText={(txt) => updateField('weight', txt)}
                  maxLength={5}
                />
              </View>

              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>{t('onboarding.targetWeightLabel')}</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder={t('onboarding.targetWeightPlaceholder')}
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  value={formData.target_weight}
                  onChangeText={(txt) => updateField('target_weight', txt)}
                  maxLength={5}
                />
              </View>
            </View>

            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => setStep(1)}
                activeOpacity={0.8}
              >
                <Ionicons name="arrow-back" size={18} color="#064E3B" />
                <Text style={styles.secondaryButtonText}>{t('onboarding.backBtn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.primaryButton,
                  { flex: 2 },
                  (!formData.height || !formData.weight) && styles.buttonDisabled,
                ]}
                disabled={!formData.height || !formData.weight}
                onPress={() => setStep(3)}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryButtonText}>{t('onboarding.goToMeasurementsBtn')}</Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ========================================================================= */}
        {/* ADIM 3: VÜCUT ÖLÇÜLERİ */}
        {/* ========================================================================= */}
        {step === 3 && (
          <View>
            <View style={styles.headerBox}>
              <Text style={styles.subHeader}>{t('onboarding.step3Eyebrow')}</Text>
              <Text style={styles.title}>{t('onboarding.step3Title')}</Text>
              <Text style={styles.subtitle}>{t('onboarding.step3Sub')}</Text>
            </View>

            <View style={styles.sectionHeaderLine}>
              <Ionicons name="shield-checkmark" size={14} color="#10B981" />
              <Text style={styles.sectionLabelInline}>{t('onboarding.requiredMeasures')}</Text>
            </View>

            <View style={styles.dualRow}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>{t('onboarding.waistLabel')}</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder={t('onboarding.waistPlaceholder')}
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  value={formData.waist_cm}
                  onChangeText={(txt) => updateField('waist_cm', txt)}
                  maxLength={5}
                />
              </View>

              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>{t('onboarding.armLabel')}</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder={t('onboarding.armPlaceholder')}
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  value={formData.arm_cm}
                  onChangeText={(txt) => updateField('arm_cm', txt)}
                  maxLength={5}
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>{t('onboarding.shoulderLabel')}</Text>
              <TextInput
                style={styles.textInput}
                placeholder={t('onboarding.shoulderPlaceholder')}
                placeholderTextColor="#94A3B8"
                keyboardType="decimal-pad"
                value={formData.shoulder_cm}
                onChangeText={(txt) => updateField('shoulder_cm', txt)}
                maxLength={5}
              />
            </View>

            <View style={styles.dualRow}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>{t('onboarding.rightLegLabel')}</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder={t('onboarding.rightLegPlaceholder')}
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  value={formData.right_leg_cm}
                  onChangeText={(txt) => updateField('right_leg_cm', txt)}
                  maxLength={5}
                />
              </View>

              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>{t('onboarding.leftLegLabel')}</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder={t('onboarding.leftLegPlaceholder')}
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  value={formData.left_leg_cm}
                  onChangeText={(txt) => updateField('left_leg_cm', txt)}
                  maxLength={5}
                />
              </View>
            </View>

            <View style={[styles.sectionHeaderLine, { marginTop: 8 }]}>
              <Ionicons name="sparkles-outline" size={14} color="#64748B" />
              <Text style={[styles.sectionLabelInline, { color: '#64748B' }]}>
                {t('onboarding.optionalMeasures')}
              </Text>
            </View>

            <View style={styles.dualRow}>
              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>{t('onboarding.chestLabel')}</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder={t('onboarding.optionalPlaceholder')}
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  value={formData.chest_cm}
                  onChangeText={(txt) => updateField('chest_cm', txt)}
                  maxLength={5}
                />
              </View>

              <View style={[styles.inputGroup, { flex: 1 }]}>
                <Text style={styles.inputLabel}>{t('onboarding.hipLabel')}</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder={t('onboarding.optionalPlaceholder')}
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  value={formData.hip_cm}
                  onChangeText={(txt) => updateField('hip_cm', txt)}
                  maxLength={5}
                />
              </View>
            </View>

            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => setStep(2)}
                activeOpacity={0.8}
              >
                <Ionicons name="arrow-back" size={18} color="#064E3B" />
                <Text style={styles.secondaryButtonText}>{t('onboarding.backBtn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryButton, { flex: 2 }]}
                onPress={() => setStep(4)}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryButtonText}>{t('onboarding.goToActivityBtn')}</Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.skipButton}
              onPress={() => setStep(4)}
              activeOpacity={0.7}
            >
              <Text style={styles.skipButtonText}>{t('onboarding.skipMeasurementsBtn')}</Text>
              <Ionicons name="chevron-forward" size={14} color="#64748B" />
            </TouchableOpacity>
          </View>
        )}

        {/* ========================================================================= */}
        {/* ADIM 4: GÜNLÜK AKTİVİTE, SPOR SAATİ, MESLEK VE HAREKETLİLİK */}
        {/* ========================================================================= */}
        {step === 4 && (
          <View>
            <View style={styles.headerBox}>
              <Text style={styles.subHeader}>{t('onboarding.step4Eyebrow')}</Text>
              <Text style={styles.title}>{t('onboarding.step4Title')}</Text>
              <Text style={styles.subtitle}>{t('onboarding.step4Sub')}</Text>
            </View>

            <Text style={styles.sectionLabel}>{t('onboarding.workoutDaysLabel')}</Text>
            <View style={styles.frequencyRow}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((num) => {
                const selected = formData.workout_days_per_week === num;
                return (
                  <TouchableOpacity
                    key={num}
                    style={[styles.freqButton, selected && styles.freqButtonSelected]}
                    onPress={() => updateField('workout_days_per_week', num)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[styles.freqButtonText, selected && styles.freqButtonTextSelected]}
                    >
                      {num}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>{t('onboarding.workoutHoursLabel')}</Text>
              <TextInput
                style={styles.textInput}
                placeholder={t('onboarding.workoutHoursPlaceholder')}
                placeholderTextColor="#94A3B8"
                keyboardType="decimal-pad"
                value={formData.workout_hours_per_day}
                onChangeText={(txt) => updateField('workout_hours_per_day', txt)}
                maxLength={4}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>{t('onboarding.occupationLabel')}</Text>
              <TextInput
                style={styles.textInput}
                placeholder={t('onboarding.occupationPlaceholder')}
                placeholderTextColor="#94A3B8"
                value={formData.occupation}
                onChangeText={(txt) => updateField('occupation', txt)}
              />
            </View>

            <Text style={[styles.sectionLabel, { marginTop: 10 }]}>
              {t('onboarding.workActivityLabel')}
            </Text>
            {(
              [
                { id: 'sedentary', icon: 'laptop-outline' },
                { id: 'light', icon: 'walk-outline' },
                { id: 'moderate', icon: 'bicycle-outline' },
                { id: 'heavy', icon: 'barbell-outline' },
              ] as const
            ).map((item) => {
              const selected = formData.work_activity_level === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[
                    styles.activityOptionCard,
                    selected && styles.activityOptionCardSelected,
                  ]}
                  onPress={() => updateField('work_activity_level', item.id)}
                  activeOpacity={0.8}
                >
                  <View
                    style={[styles.activityIconBox, selected && styles.activityIconBoxSelected]}
                  >
                    <Ionicons
                      name={item.icon as any}
                      size={20}
                      color={selected ? '#10B981' : '#64748B'}
                    />
                  </View>
                  <View style={styles.cardContent}>
                    <Text style={[styles.cardTitle, selected && styles.cardTitleSelected]}>
                      {t(`onboarding.activities.${item.id}.title`)}
                    </Text>
                    <Text style={styles.cardDesc}>
                      {t(`onboarding.activities.${item.id}.desc`)}
                    </Text>
                  </View>
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={selected ? '#10B981' : '#CBD5E1'}
                  />
                </TouchableOpacity>
              );
            })}

            <View style={styles.buttonRow}>
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => setStep(3)}
                activeOpacity={0.8}
              >
                <Ionicons name="arrow-back" size={18} color="#064E3B" />
                <Text style={styles.secondaryButtonText}>{t('onboarding.backBtn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryButton, { flex: 2 }]}
                onPress={handleComplete}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.primaryButtonText}>{t('onboarding.startPlanBtn')}</Text>
                    <Ionicons name="checkmark-done" size={18} color="#FFFFFF" />
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAF8',
  },
  topProgressContainer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 8,
  },
  stepIndicatorRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 6,
  },
  stepSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  stepSegmentActive: {
    backgroundColor: '#10B981',
  },
  stepSegmentInactive: {
    backgroundColor: '#E2EFE7',
  },
  stepCounterText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#10B981',
    letterSpacing: 1.2,
  },
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 40,
  },
  headerBox: {
    marginBottom: 20,
  },
  subHeader: {
    fontSize: 11,
    fontWeight: '800',
    color: '#10B981',
    letterSpacing: 1.5,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#064E3B',
    marginTop: 2,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#064E3B',
    letterSpacing: 0.8,
    marginBottom: 10,
    marginLeft: 2,
  },
  sectionHeaderLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
    marginLeft: 2,
  },
  sectionLabelInline: {
    fontSize: 11,
    fontWeight: '800',
    color: '#064E3B',
    letterSpacing: 0.8,
  },

  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#E2EFE7',
    marginBottom: 12,
    shadowColor: '#064E3B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  optionCardSelected: {
    borderColor: '#10B981',
    backgroundColor: '#F0FDF4',
  },
  cardIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  cardIconBoxSelected: {
    backgroundColor: '#D1FAE5',
  },
  cardContent: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#064E3B',
  },
  cardTitleSelected: {
    color: '#064E3B',
  },
  cardDesc: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },

  genderRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  genderCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#E2EFE7',
    gap: 8,
  },
  genderCardSelected: {
    borderColor: '#10B981',
    backgroundColor: '#F0FDF4',
  },
  genderLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  genderLabelSelected: {
    color: '#064E3B',
    fontWeight: '800',
  },

  inputGroup: {
    marginBottom: 16,
  },
  inputHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#064E3B',
    letterSpacing: 0.8,
    marginBottom: 6,
    marginLeft: 2,
  },
  badgeSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  badgeSuccessText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#10B981',
  },
  textInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#E2EFE7',
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    fontWeight: '700',
    color: '#064E3B',
    shadowColor: '#064E3B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  dualRow: {
    flexDirection: 'row',
    gap: 12,
  },

  frequencyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  freqButton: {
    width: 38,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2EFE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  freqButtonSelected: {
    borderColor: '#10B981',
    backgroundColor: '#10B981',
  },
  freqButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#64748B',
  },
  freqButtonTextSelected: {
    color: '#FFFFFF',
  },

  activityOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#E2EFE7',
    marginBottom: 10,
  },
  activityOptionCardSelected: {
    borderColor: '#10B981',
    backgroundColor: '#F0FDF4',
  },
  activityIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  activityIconBoxSelected: {
    backgroundColor: '#D1FAE5',
  },

  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 10,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10B981',
    borderRadius: 18,
    paddingVertical: 16,
    gap: 8,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  buttonDisabled: {
    backgroundColor: '#A7F3D0',
    shadowOpacity: 0,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  secondaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#E2EFE7',
    paddingVertical: 16,
    gap: 6,
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#064E3B',
  },
  skipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 4,
    marginTop: 6,
  },
  skipButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
    textDecorationLine: 'underline',
  },
});

export default OnboardingScreen;