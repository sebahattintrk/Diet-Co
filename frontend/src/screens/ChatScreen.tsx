// frontend/src/screens/ChatScreen.tsx
import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  StyleSheet,
  Modal,
  Animated,
  Dimensions,
  Easing,
  LayoutChangeEvent,
  Keyboard,
  TouchableOpacity,
  NativeEventEmitter,
  NativeModules,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { useTranslation } from 'react-i18next';

import { useUserStore, resolveSubscriptionTier, SubscriptionTier } from '@/store/userStore';
import { useChat, type ChatMessage } from '@/api/queries';
import { PaywallModal } from '@/components/PaywallModal';
import { AiConsentModal } from '@/components/AiConsentModal';
import { api } from '@/api/client';
import { onAppEvent } from '@/services/appEvents';
import { HEALTH_DISCLAIMER } from '@/constants/legal';
import i18n, { AppLanguage, changeAppLanguage } from '@/i18n';

const { width, height } = Dimensions.get('window');
const MAX_TURNS_PER_CHAT = 10;
const PLAN_DAILY_LIMITS: Record<SubscriptionTier, number> = { free: 3, plus: 15, pro: 30 };

// Sunucudaki checkLimit.quotaSnapshot ile aynı şekil
type AiQuota = {
  tier?: SubscriptionTier;
  dailyLimit: number;
  usedToday: number;
  remaining: number;
  resetsAt?: string;
  upgradeTier?: 'plus' | 'pro' | null;
};

function normalizeQuota(raw: any, fallbackTier: SubscriptionTier): AiQuota | null {
  if (!raw || typeof raw !== 'object') return null;
  const dailyLimit = Number(raw.dailyLimit);
  if (!Number.isFinite(dailyLimit) || dailyLimit <= 0) return null;
  const remaining = Math.max(0, Math.min(dailyLimit, Number(raw.remaining ?? raw.remainingQuestions ?? 0)));
  return {
    tier: (raw.tier as SubscriptionTier) || fallbackTier,
    dailyLimit,
    remaining,
    usedToday: Math.max(0, Number(raw.usedToday ?? dailyLimit - remaining)),
    resetsAt: raw.resetsAt,
    upgradeTier: raw.upgradeTier ?? (fallbackTier === 'free' ? 'plus' : fallbackTier === 'plus' ? 'pro' : null),
  };
}

const CHAT_TR = {
  chat: {
    defaultFriendName: 'Dostum',
    newChatTitle: 'Yeni Sohbet',
    genericChatTitle: 'Sohbet',
    deleteChatTitle: 'Sohbeti Sil',
    deleteChatDesc: 'Bu sohbet kaydı kalıcı olarak silinecek.',
    cancel: 'Vazgeç',
    delete: 'Sil',
    upgradeSuccessTitle: 'Tebrikler! 🎉',
    upgradeSuccessDesc: 'DietCo {{plan}} aktif edildi. Tüm koçluk özellikleri hazır!',
    errorTitle: 'Hata',
    upgradeErrorDesc: 'Üyelik yükseltilemedi: {{error}}',
    fallbackReply: 'Mesajını aldım ama şu an cevap oluşturamadım. Lütfen tekrar dener misin?',
    defaultMealName: 'Öğün',
    networkErrorReply:
      'Bağlantı sorunu yüzünden mesajın ulaşmadı, bu yüzden hiçbir şey kaydedilmedi. Bağlantını kontrol edip tekrar dener misin, {{name}}?',
    upgradeProBtn: 'Yükselt',
    newBtn: 'Yeni',
    bannerTitle: 'DietCo Plus & Pro’ya Geç',
    bannerSub: 'Günde 30 mesaja kadar AI koçluk ve analizin kilidini aç!',
    bannerInspect: 'İncele',
    maxTurnsTitle: 'Sohbet Limiti Doldu',
    maxTurnsDesc: 'Tek bir sohbette en fazla 10 konuşma yapabilirsin. Devam etmek için yeni bir sohbet başlat.',
    startNewChatBtn: 'Yeni Sohbet Aç',
    quotaLabel: 'Bugünkü mesaj hakkın',
    quotaRenews: '00:00’da yenilenir',
    dailyLimitTitle: 'Günlük Mesaj Hakkın Doldu',
    dailyLimitDesc: 'Bugünkü {{limit}} AI Koç mesaj hakkının tamamını kullandın. Hakların gece 00:00’da (TSİ) yenilenir.',
    dailyLimitUpgradeHint: '{{plan}} ile günde {{next}} mesaj gönderebilirsin.',
    upgradePlanBtn: 'Planı Yükselt',
    okBtn: 'Tamam',
    heroGreeting: 'Sorabilirsiniz, {{name}}.',
    heroSub: 'Beslenme hedefin, kalori dengesi veya pratik tarifler hakkında konuşalım.',
    thinking: 'Koç hazırlıyor…',
    inputPlaceholder: "DietCo AI'a bir şey sor…",
    historyTitle: 'Sohbet Geçmişi',
    startNewChat: 'Yeni Sohbet Başlat',
    untitledChat: 'İsimsiz Sohbet',
    nutritionSummaryBadge: 'BESİN ÖZETİ',
    savedPill: '✓ Kaydedildi',
    calLabel: 'KALORİ',
    proLabel: 'PROTEİN',
    carbLabel: 'KARB',
    fatLabel: 'YAĞ',
    gramUnit: 'gram',
    suggestions: {
      weight_gain: [
        'İştahım yokken temiz kalori nasıl artırabilirim?',
        'Gece yatmadan önce ne yemem kilo aldırır?',
        'Bütçemi yormayacak yüksek kalorili ara öğün öner',
      ],
      fat_loss: [
        'Kilo verirken kas kaybetmemek için ne yapmalıyım?',
        'Tatlı krizlerini bastırmak için pratik ara öğün',
        'Açlık hissettiğimde kalorisi sıfıra yakın ne yiyebilirim?',
      ],
      muscle_gain: [
        'Bugün pratik ve yüksek proteinli ne yiyebilirim?',
        'Antrenmandan hemen önce ve sonra ne tüketmeliyim?',
        'Kas kütlemi artırırken yağlanmayı nasıl önlerim?',
      ],
      maintain: [
        'Hafta sonu kaçamağı yaptım, bugün nasıl dengelemeliyim?',
        'Bütçeme uygun dengeli bir gün menüsü önerir misin?',
        'Günlük su ve lif ihtiyacımı nasıl tamamlarım?',
      ],
    },
  },
};

const CHAT_EN = {
  chat: {
    defaultFriendName: 'Friend',
    newChatTitle: 'New Chat',
    genericChatTitle: 'Chat',
    deleteChatTitle: 'Delete Chat',
    deleteChatDesc: 'This chat history will be permanently deleted.',
    cancel: 'Cancel',
    delete: 'Delete',
    upgradeSuccessTitle: 'Congrats! 🎉',
    upgradeSuccessDesc: 'DietCo {{plan}} is now active. All coaching features are unlocked!',
    errorTitle: 'Error',
    upgradeErrorDesc: 'Could not upgrade membership: {{error}}',
    fallbackReply: "I received your message, but couldn't generate a reply right now. Please try again.",
    defaultMealName: 'Meal',
    networkErrorReply:
      'Your message could not be delivered due to a connection issue, so nothing was logged. Please check your connection and try again, {{name}}?',
    upgradeProBtn: 'Upgrade',
    newBtn: 'New',
    bannerTitle: 'Upgrade to DietCo Plus & Pro',
    bannerSub: 'Unlock up to 30 daily AI coaching chats and smart nutrition analysis!',
    bannerInspect: 'Explore',
    maxTurnsTitle: 'Chat Limit Reached',
    maxTurnsDesc: 'Each conversation supports up to 10 messages. Start a new chat to continue.',
    startNewChatBtn: 'Start New Chat',
    quotaLabel: 'Messages left today',
    quotaRenews: 'renews at 00:00',
    dailyLimitTitle: 'Daily Message Limit Reached',
    dailyLimitDesc: 'You have used all {{limit}} AI Coach messages for today. They renew at midnight (Istanbul time).',
    dailyLimitUpgradeHint: 'With {{plan}} you can send {{next}} messages per day.',
    upgradePlanBtn: 'Upgrade Plan',
    okBtn: 'OK',
    heroGreeting: 'Ask away, {{name}}.',
    heroSub: "Let's talk about your nutrition goals, calorie balance, or quick recipes.",
    thinking: 'Coach is thinking…',
    inputPlaceholder: 'Ask DietCo AI anything…',
    historyTitle: 'Chat History',
    startNewChat: 'Start New Chat',
    untitledChat: 'Untitled Chat',
    nutritionSummaryBadge: 'NUTRITION SUMMARY',
    savedPill: '✓ Logged',
    calLabel: 'CALORIES',
    proLabel: 'PROTEIN',
    carbLabel: 'CARBS',
    fatLabel: 'FAT',
    gramUnit: 'grams',
    suggestions: {
      weight_gain: [
        'How can I increase clean calories when I have low appetite?',
        'What should I eat before bed to support healthy weight gain?',
        'Suggest a budget-friendly high-calorie snack',
      ],
      fat_loss: [
        'How do I avoid losing muscle while losing fat?',
        'Quick snack ideas to beat sweet cravings',
        'What near-zero calorie foods can I eat when hungry?',
      ],
      muscle_gain: [
        'What quick, high-protein meal can I eat today?',
        'What should I eat right before and after training?',
        'How can I build muscle mass while minimizing fat gain?',
      ],
      maintain: [
        'I had a weekend cheat meal, how should I balance today?',
        'Can you suggest a budget-friendly balanced daily menu?',
        'How can I meet my daily water and fiber goals?',
      ],
    },
  },
};

try {
  i18n.addResourceBundle('tr', 'translation', CHAT_TR, true, true);
  i18n.addResourceBundle('en', 'translation', CHAT_EN, true, true);
} catch (_) {}

interface MacroItemData {
  food_name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fats_g: number;
}

interface MacroSummaryData {
  items: MacroItemData[];
  total: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fats_g: number;
  };
}

type ExtendedChatMessage = ChatMessage & {
  macroSummary?: MacroSummaryData | null;
  // Sunucu yanıt veremedi ve hakkı iade etti → bu mesaj 10 tur sınırına sayılmaz
  failed?: boolean;
};

interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  messages: ExtendedChatMessage[];
}

function DynamicAmbientBackground() {
  const orbAnim1 = useRef(new Animated.Value(0)).current;
  const orbAnim2 = useRef(new Animated.Value(0)).current;
  const orbAnim3 = useRef(new Animated.Value(0)).current;
  const orbAnim4 = useRef(new Animated.Value(0)).current;
  const sweepAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const createLoop = (anim: Animated.Value, duration: number) => {
      return Animated.loop(
        Animated.sequence([
          Animated.timing(anim, {
            toValue: 1,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      );
    };

    const anim1 = createLoop(orbAnim1, 9500);
    const anim2 = createLoop(orbAnim2, 12000);
    const anim3 = createLoop(orbAnim3, 14000);
    const anim4 = createLoop(orbAnim4, 17000);
    const sweep = Animated.loop(
      Animated.timing(sweepAnim, {
        toValue: 1,
        duration: 22000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    anim1.start();
    anim2.start();
    anim3.start();
    anim4.start();
    sweep.start();

    return () => {
      anim1.stop();
      anim2.stop();
      anim3.stop();
      anim4.stop();
      sweep.stop();
    };
  }, [orbAnim1, orbAnim2, orbAnim3, orbAnim4, sweepAnim]);

  const orb1Style = {
    transform: [
      { translateX: orbAnim1.interpolate({ inputRange: [0, 1], outputRange: [20, -45] }) },
      { translateY: orbAnim1.interpolate({ inputRange: [0, 1], outputRange: [-30, 40] }) },
      { scale: orbAnim1.interpolate({ inputRange: [0, 1], outputRange: [1, 1.28] }) },
    ],
  };

  const orb2Style = {
    transform: [
      { translateX: orbAnim2.interpolate({ inputRange: [0, 1], outputRange: [-40, 35] }) },
      { translateY: orbAnim2.interpolate({ inputRange: [0, 1], outputRange: [10, -50] }) },
      { scale: orbAnim2.interpolate({ inputRange: [0, 1], outputRange: [1.15, 0.9] }) },
    ],
  };

  const orb3Style = {
    transform: [
      { translateX: orbAnim3.interpolate({ inputRange: [0, 1], outputRange: [30, -25] }) },
      { translateY: orbAnim3.interpolate({ inputRange: [0, 1], outputRange: [40, -20] }) },
      { scale: orbAnim3.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.2] }) },
    ],
  };

  const orb4Style = {
    transform: [
      { translateX: orbAnim4.interpolate({ inputRange: [0, 1], outputRange: [-15, 25] }) },
      { translateY: orbAnim4.interpolate({ inputRange: [0, 1], outputRange: [-20, 15] }) },
      { scale: orbAnim4.interpolate({ inputRange: [0, 1], outputRange: [1.05, 0.85] }) },
    ],
  };

  const sweepStyle = {
    transform: [
      {
        translateX: sweepAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [-width, width],
        }),
      },
      { rotate: '18deg' },
    ],
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient
        colors={['#F0FDF4', '#F8FAFC', '#F0FDFA', '#FFFFFF']}
        locations={[0, 0.4, 0.75, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View style={[styles.auroraOrb, styles.orbTopRight, orb1Style]}>
        <LinearGradient
          colors={['rgba(16, 185, 129, 0.34)', 'rgba(52, 211, 153, 0.15)', 'transparent']}
          locations={[0, 0.55, 1]}
          style={styles.fillRounded}
        />
      </Animated.View>
      <Animated.View style={[styles.auroraOrb, styles.orbMidLeft, orb2Style]}>
        <LinearGradient
          colors={['rgba(6, 182, 212, 0.26)', 'rgba(20, 184, 166, 0.12)', 'transparent']}
          locations={[0, 0.6, 1]}
          style={styles.fillRounded}
        />
      </Animated.View>
      <Animated.View style={[styles.auroraOrb, styles.orbBottomRight, orb3Style]}>
        <LinearGradient
          colors={['rgba(74, 222, 128, 0.3)', 'rgba(167, 243, 208, 0.1)', 'transparent']}
          locations={[0, 0.5, 1]}
          style={styles.fillRounded}
        />
      </Animated.View>
      <Animated.View style={[styles.auroraOrb, styles.orbCenterSmall, orb4Style]}>
        <LinearGradient
          colors={['rgba(217, 249, 157, 0.28)', 'rgba(190, 242, 100, 0.08)', 'transparent']}
          locations={[0, 0.5, 1]}
          style={styles.fillRounded}
        />
      </Animated.View>

      <Animated.View style={[styles.lightSweep, sweepStyle]}>
        <LinearGradient
          colors={['transparent', 'rgba(255,255,255,0.5)', 'transparent']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ flex: 1 }}
        />
      </Animated.View>

      <LinearGradient
        colors={['rgba(255,255,255,0.35)', 'rgba(255,255,255,0.1)', 'rgba(255,255,255,0.5)']}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

function RotatingGlowRing() {
  const rotateAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 6000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [rotateAnim]);

  const rotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View style={[styles.rotatingRing, { transform: [{ rotate }] }]}>
      <LinearGradient
        colors={['#059669', 'transparent', 'transparent', '#10B981']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.rotatingRingGradient}
      />
    </Animated.View>
  );
}

function SuggestionCard({ text, onPress }: { text: string; onPress: () => void }) {
  const scale = useRef(new Animated.Value(1)).current;

  const onPressIn = () => {
    Animated.spring(scale, { toValue: 0.97, useNativeDriver: true, friction: 6 }).start();
  };
  const onPressOut = () => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 5 }).start();
  };

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={styles.heroSuggestionCard}
      >
        <LinearGradient
          colors={['#059669', '#10B981']}
          style={styles.suggestionAccentBar}
        />
        <View style={styles.suggestionSparkleDot}>
          <Ionicons name="sparkles" size={12} color="#059669" />
        </View>
        <Text style={styles.heroSuggestionText}>{text}</Text>
        <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
      </Pressable>
    </Animated.View>
  );
}

export function ChatScreen() {
  const { t, i18n: i18nInstance } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const user = useUserStore((s: any) => s.user);
  const setUser = useUserStore((s: any) => s.setUser);
  const userId = useUserStore((s: any) => Number(s.user?.id) || 1);
  const setSubscriptionTier = useUserStore((s: any) => s.setSubscriptionTier);
  const chat = useChat(userId);
  const queryClient = useQueryClient();

  const currentLang: AppLanguage = i18nInstance.language?.startsWith('en') ? 'en' : 'tr';

  const handleToggleLanguage = async (lang: AppLanguage) => {
    if (lang === currentLang) return;
    try {
      Haptics?.selectionAsync?.();
    } catch (_) {}
    await changeAppLanguage(lang);
  };

  const userTier: SubscriptionTier = resolveSubscriptionTier(user);
  const isPaidMember = userTier === 'plus' || userTier === 'pro';

  const SESSIONS_STORAGE_KEY = `@fitintel_chat_sessions_${userId}`;
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [historyModalVisible, setHistoryModalVisible] = useState(false);
  const [paywallVisible, setPaywallVisible] = useState(false);
  const [paywallInitialTier, setPaywallInitialTier] = useState<'plus' | 'pro'>('pro');
  const [consentVisible, setConsentVisible] = useState(false);
  const [quota, setQuota] = useState<AiQuota | null>(null);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (Platform.OS !== 'ios' || !NativeModules.WatchBridge) return;
    const emitter = new NativeEventEmitter(NativeModules.WatchBridge);
    const sub = emitter.addListener('WatchDataUpdated', () => {
      queryClient.invalidateQueries();
    });
    return () => sub.remove();
  }, [queryClient]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const subShow = Keyboard.addListener(showEvent, () => setIsKeyboardVisible(true));
    const subHide = Keyboard.addListener(hideEvent, () => setIsKeyboardVisible(false));

    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  // Kalan günlük mesaj hakkı — sunucu tek doğruluk kaynağıdır
  const fetchQuota = useCallback(async (): Promise<AiQuota | null> => {
    try {
      const res = await api.get('/api/chat/quota');
      const q = normalizeQuota(res.data?.quota, userTier);
      if (q) setQuota(q);
      return q;
    } catch (_) {
      return null;
    }
  }, [userTier]);

  useFocusEffect(
    useCallback(() => {
      fetchQuota();
    }, [fetchQuota])
  );

  // Ekran her açıldığında planı sunucudan tazele (rozet mesaj atmadan güncel olsun)
  useFocusEffect(
    useCallback(() => {
      useUserStore.getState().refreshMe();
    }, [])
  );

  // Satın alma / geri yükleme / mağaza değişikliği doğrulandığında: rozet store'dan, kota olaydan
  useEffect(() => {
    return onAppEvent('subscriptionSynced', (e) => {
      const q = normalizeQuota(e.quota, e.verifiedTier);
      if (q && e.tier === e.verifiedTier) setQuota(q);
      else if (e.tier !== e.verifiedTier) {
        // Sunucu henüz doğrulamadı: göstergeyi yeni planın limitine göre geçici güncelle
        setQuota((prev) =>
          prev && prev.dailyLimit < PLAN_DAILY_LIMITS[e.tier]
            ? { ...prev, tier: e.tier, dailyLimit: PLAN_DAILY_LIMITS[e.tier], remaining: PLAN_DAILY_LIMITS[e.tier], usedToday: 0 }
            : prev
        );
      } else fetchQuota();
    });
  }, [fetchQuota]);

  // Plan değiştiyse (ör. Profil'den yükseltme) kotayı yeniden al
  useEffect(() => {
    if (quota?.tier && quota.tier !== userTier) fetchQuota();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userTier]);

  // Gece 00:00'da (TSİ) yenilenme anı geldiğinde göstergeyi tazele
  useEffect(() => {
    if (!quota?.resetsAt) return;
    const ms = new Date(quota.resetsAt).getTime() - Date.now();
    if (!Number.isFinite(ms) || ms <= 0 || ms > 26 * 60 * 60 * 1000) return;
    const id = setTimeout(fetchQuota, ms + 2000);
    return () => clearTimeout(id);
  }, [quota?.resetsAt, fetchQuota]);

  const showDailyLimitAlert = (q: AiQuota | null, serverMessage?: string) => {
    const limit = q?.dailyLimit ?? PLAN_DAILY_LIMITS[userTier];
    const target = q?.upgradeTier ?? (userTier === 'free' ? 'plus' : userTier === 'plus' ? 'pro' : null);
    const parts = [serverMessage || t('chat.dailyLimitDesc', { limit })];
    if (target && !serverMessage) {
      parts.push(
        t('chat.dailyLimitUpgradeHint', {
          plan: target === 'pro' ? 'DietCo Pro' : 'DietCo Plus',
          next: PLAN_DAILY_LIMITS[target],
        })
      );
    }
    try {
      Haptics?.notificationAsync?.(Haptics.NotificationFeedbackType.Warning);
    } catch (_) {}
    if (!target) {
      Alert.alert(t('chat.dailyLimitTitle'), parts.join('\n\n'), [{ text: t('chat.okBtn') }]);
      return;
    }
    Alert.alert(t('chat.dailyLimitTitle'), parts.join('\n\n'), [
      { text: t('chat.cancel'), style: 'cancel' },
      {
        text: t('chat.upgradePlanBtn'),
        onPress: () => {
          setPaywallInitialTier(target);
          setPaywallVisible(true);
        },
      },
    ]);
  };

  const firstName = useMemo(() => {
    if (!user?.name) return t('chat.defaultFriendName');
    return user.name.trim().split(' ')[0];
  }, [user?.name, t]);

  const suggestions = useMemo(() => {
    const goalKey = (user?.goal || 'muscle_gain') as keyof typeof CHAT_TR.chat.suggestions;
    const translated = t(`chat.suggestions.${goalKey}`, { returnObjects: true }) as unknown as string[];
    if (Array.isArray(translated) && translated.length > 0) {
      return translated;
    }
    const dict = currentLang === 'en' ? CHAT_EN.chat.suggestions : CHAT_TR.chat.suggestions;
    return dict[goalKey] || dict.muscle_gain;
  }, [user?.goal, currentLang, t]);

  const currentSession = useMemo(() => {
    return sessions.find((s) => s.id === activeSessionId) || null;
  }, [sessions, activeSessionId]);

  const messages = currentSession ? currentSession.messages : [];
  const userTurnCount = useMemo(
    () => messages.filter((m: ExtendedChatMessage) => m.role === 'user' && !m.failed).length,
    [messages]
  );

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(SESSIONS_STORAGE_KEY);
        if (saved) {
          const parsed: ChatSession[] = JSON.parse(saved);
          if (parsed.length > 0) {
            setSessions(parsed);
            setActiveSessionId(parsed[0].id);
            return;
          }
        }
        startNewChat();
      } catch (e) {
        console.log('Oturum yükleme hatası:', e);
      }
    })();
  }, [userId]);

  const saveSessionsToStorage = async (updatedSessions: ChatSession[]) => {
    setSessions(updatedSessions);
    try {
      await AsyncStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(updatedSessions));
    } catch (e) {
      console.log('Oturum kaydetme hatası:', e);
    }
  };

  const startNewChat = () => {
    try {
      Haptics?.impactAsync?.(Haptics.ImpactFeedbackStyle.Light);
    } catch (_) {}

    const newSession: ChatSession = {
      id: Date.now().toString(),
      title: t('chat.newChatTitle'),
      createdAt: Date.now(),
      messages: [],
    };
    const updated = [newSession, ...sessions.filter((s) => s.messages.length > 0)];
    saveSessionsToStorage(updated);
    setActiveSessionId(newSession.id);
    setHistoryModalVisible(false);
  };

  const deleteSession = (sessionId: string) => {
    Alert.alert(t('chat.deleteChatTitle'), t('chat.deleteChatDesc'), [
      { text: t('chat.cancel'), style: 'cancel' },
      {
        text: t('chat.delete'),
        style: 'destructive',
        onPress: () => {
          const filtered = sessions.filter((s) => s.id !== sessionId);
          saveSessionsToStorage(filtered);
          if (activeSessionId === sessionId) {
            if (filtered.length > 0) {
              setActiveSessionId(filtered[0].id);
            } else {
              startNewChat();
            }
          }
        },
      },
    ]);
  };

  useEffect(() => {
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, [messages.length, chat?.isPending, isSending]);

  // PaywallModal, Plus/Pro yetkisini sunucuda (RevenueCat) doğruladıktan SONRA burayı çağırır.
  const handleUpgradeSuccess = async (tier?: SubscriptionTier) => {
    const resolved: 'plus' | 'pro' = tier === 'plus' ? 'plus' : 'pro';
    try {
      await useUserStore.getState().refreshMe();
      // Yükseltmede sunucu bugünkü sayacı sıfırladı → göstergeyi beklemeden yeni plana göre güncelle
      setQuota((prev) =>
        prev
          ? { ...prev, tier: resolved, dailyLimit: PLAN_DAILY_LIMITS[resolved], remaining: PLAN_DAILY_LIMITS[resolved], usedToday: 0, upgradeTier: resolved === 'plus' ? 'pro' : null }
          : prev
      );
      await fetchQuota();
      queryClient.invalidateQueries();
      Alert.alert(
        t('chat.upgradeSuccessTitle'),
        t('chat.upgradeSuccessDesc', { plan: resolved === 'plus' ? 'Plus' : 'Pro' })
      );
    } catch (e: any) {
      Alert.alert(t('chat.errorTitle'), t('chat.upgradeErrorDesc', { error: e?.message || '' }));
    }
  };

  const send = async (text?: string) => {
    const content = (text ?? draft).trim();
    if (!content || isSending) return;

    // Günlük toplam mesaj hakkı bittiyse istek atma (sunucu da ayrıca engeller).
    // Yerel değer bayat olabilir (ör. az önce plan yükseltildi) → önce sunucudan tazele.
    if (quota && quota.remaining <= 0) {
      const fresh = await fetchQuota();
      if (!fresh || fresh.remaining <= 0) {
        showDailyLimitAlert(fresh || quota);
        return;
      }
    }

    // Bir sohbette maksimum 10 konuşma sınırı
    if (userTurnCount >= MAX_TURNS_PER_CHAT) {
      Alert.alert(t('chat.maxTurnsTitle'), t('chat.maxTurnsDesc'), [
        { text: t('chat.cancel'), style: 'cancel' },
        { text: t('chat.startNewChatBtn'), onPress: startNewChat },
      ]);
      return;
    }

    try {
      Haptics?.impactAsync?.(Haptics.ImpactFeedbackStyle.Medium);
    } catch (_) {}

    const userMsg: ExtendedChatMessage = { role: 'user', content };
    const currentMsgs = currentSession ? currentSession.messages : [];
    const newMessages = [...currentMsgs, userMsg];

    const sessionTitle =
      currentMsgs.length === 0
        ? content.slice(0, 24) + (content.length > 24 ? '…' : '')
        : currentSession?.title || t('chat.genericChatTitle');

    const updatedSessions = sessions.map((s) =>
      s.id === activeSessionId
        ? { ...s, title: sessionTitle, messages: newMessages }
        : s
    );
    saveSessionsToStorage(updatedSessions);
    setDraft('');
    setIsSending(true);

    try {
      const response = await api.post(
        '/api/chat',
        {
          message: content,
          userId,
          // Sunucu, sohbet geçmişini ve 10 tur sınırını bu kimlikle veritabanından yönetir
          sessionId: activeSessionId,
          language: currentLang,
        },
        {
          headers: { 'Accept-Language': currentLang },
          timeout: 35000,
        }
      );
      const res = response.data;
      const nextQuota = normalizeQuota(res?.quota, userTier);
      if (nextQuota) setQuota(nextQuota);
      else if (Number.isFinite(Number(res?.remainingQuestions)) && Number(res?.dailyLimit) > 0) {
        setQuota(normalizeQuota({ remaining: res.remainingQuestions, dailyLimit: res.dailyLimit }, userTier));
      }

      try {
        Haptics?.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
      } catch (_) {}

      if (res?.user) {
        try {
          if (typeof setUser === 'function') setUser(res.user);
          useUserStore.setState({ user: res.user });
        } catch (_) {}
      }

      const savedCount = Array.isArray(res?.loggedItems)
        ? res.loggedItems.length
        : res?.loggedItem
          ? 1
          : 0;
      if (savedCount > 0) {
        queryClient.invalidateQueries();
        if (Platform.OS === 'ios') {
          NativeModules.WatchBridge?.notifyWatchRefresh?.();
        }
      }

      const replyContent = res?.reply || t('chat.fallbackReply');

      const computedMacroSummary: MacroSummaryData | null = res?.macroSummary
        ? res.macroSummary
        : res?.loggedItem
        ? {
            items: [
              {
                food_name: res.loggedItem.food_name || t('chat.defaultMealName'),
                calories: Number(res.loggedItem.calories || 0),
                protein_g: Number(res.loggedItem.protein_g || 0),
                carbs_g: Number(res.loggedItem.carbs_g || 0),
                fats_g: Number(res.loggedItem.fats_g || 0),
              },
            ],
            total: {
              calories: Number(res.loggedItem.calories || 0),
              protein_g: Number(res.loggedItem.protein_g || 0),
              carbs_g: Number(res.loggedItem.carbs_g || 0),
              fats_g: Number(res.loggedItem.fats_g || 0),
            },
          }
        : null;

      const withAssistant: ExtendedChatMessage[] = [
        ...newMessages,
        {
          role: 'assistant',
          content: replyContent,
          macroSummary: computedMacroSummary,
        },
      ];

      const finalizedSessions = updatedSessions.map((s) =>
        s.id === activeSessionId ? { ...s, messages: withAssistant } : s
      );
      saveSessionsToStorage(finalizedSessions);
    } catch (err: any) {
      const status = err?.response?.status;
      const errCode = err?.response?.data?.code;
      const errMsg = err?.response?.data?.error;
      const errQuota = normalizeQuota(err?.response?.data?.quota, userTier);
      if (errQuota) setQuota(errQuota);
      const restoreDraft = () => {
        saveSessionsToStorage(
          sessions.map((s) => (s.id === activeSessionId ? { ...s, messages: currentMsgs } : s))
        );
        setDraft(content);
      };

      // Tek sohbette 10 tur sınırı (sunucu tarafında doğrulanır)
      if (errCode === 'CHAT_TURN_LIMIT_REACHED') {
        restoreDraft();
        Alert.alert(t('chat.maxTurnsTitle'), errMsg || t('chat.maxTurnsDesc'), [
          { text: t('chat.cancel'), style: 'cancel' },
          { text: t('chat.startNewChatBtn'), onPress: startNewChat },
        ]);
        return;
      }

      // Üçüncü taraf AI veri paylaşımı izni yok
      if (errCode === 'AI_CONSENT_REQUIRED') {
        restoreDraft();
        setConsentVisible(true);
        return;
      }

      // Günlük limit / deneme süresi
      if (
        errCode === 'DAILY_LIMIT_REACHED' ||
        errCode === 'PLUS_LIMIT_REACHED' ||
        errCode === 'PRO_LIMIT_REACHED' ||
        errCode === 'TRIAL_EXPIRED' ||
        errCode === 'LIMIT_REACHED'
      ) {
        restoreDraft();
        const dq =
          errQuota ||
          normalizeQuota(
            { dailyLimit: err?.response?.data?.dailyLimit ?? PLAN_DAILY_LIMITS[userTier], remaining: 0 },
            userTier
          );
        if (dq) setQuota({ ...dq, remaining: 0, usedToday: dq.dailyLimit });
        showDailyLimitAlert(dq, errMsg);
        return;
      }

      // AI yanıt veremedi → sunucu hakkı iade etti; kullanıcıya bildir
      fetchQuota();
      const failedMessages: ExtendedChatMessage[] = [...currentMsgs, { ...userMsg, failed: true }];
      if (errCode === 'AI_UNAVAILABLE' || errCode === 'QUOTA_SERVICE_UNAVAILABLE' || status === 503) {
        const withNotice: ExtendedChatMessage[] = [
          ...failedMessages,
          { role: 'assistant', content: errMsg || t('chat.networkErrorReply', { name: firstName }) },
        ];
        saveSessionsToStorage(
          updatedSessions.map((s) => (s.id === activeSessionId ? { ...s, messages: withNotice } : s))
        );
        setDraft(content);
        return;
      }

      console.log('🔴 Chat Bağlantı Hatası:', err?.message);

      const errorReply = t('chat.networkErrorReply', { name: firstName });
      const withError: ExtendedChatMessage[] = [
        ...failedMessages,
        { role: 'assistant', content: errorReply },
      ];
      saveSessionsToStorage(
        updatedSessions.map((s) => (s.id === activeSessionId ? { ...s, messages: withError } : s))
      );
      setDraft(content);
    } finally {
      setIsSending(false);
    }
  };

  const isCoachThinking = chat?.isPending || isSending;

  const onHeaderLayout = useCallback((e: LayoutChangeEvent) => {
    setHeaderHeight(e.nativeEvent.layout.height);
  }, []);

  return (
    <View style={styles.rootContainer}>
      <DynamicAmbientBackground />

      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Header — Dengeli ve Sade Yerleşim */}
        <View style={styles.headerShadowWrap} onLayout={onHeaderLayout}>
          <BlurView intensity={55} tint="light" style={styles.headerGlass}>
            <View style={styles.headerLeftGroup}>
              <Pressable
                onPress={() => setHistoryModalVisible(true)}
                hitSlop={12}
                style={styles.headerCircleBtn}
              >
                <Ionicons name="menu" size={20} color="#0F172A" />
              </Pressable>

              <View style={styles.modelBadgeGlass}>
                <View style={styles.onlinePulsingDot} />
                <Text style={styles.modelBadgeText} numberOfLines={1}>
                  DietCo AI
                </Text>
                <View
                  style={[
                    styles.proMiniPill,
                    userTier === 'free' && styles.freeMiniPill,
                    userTier === 'pro' && styles.proGoldPill,
                  ]}
                >
                  <Text style={[styles.proMiniText, userTier === 'free' && styles.freeMiniText, userTier === 'pro' && styles.proGoldText]}>
                    {userTier === 'pro' ? 'PRO' : userTier === 'plus' ? 'PLUS' : 'FREE'}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.headerRightGroup}>
              <View style={styles.langPill}>
                {(
                  [
                    { code: 'tr', label: 'TR' },
                    { code: 'en', label: 'EN' },
                  ] as const
                ).map((item) => {
                  const active = currentLang === item.code;
                  return (
                    <Pressable
                      key={item.code}
                      onPress={() => handleToggleLanguage(item.code)}
                      style={[styles.langBtn, active && styles.langBtnActive]}
                    >
                      <Text style={[styles.langBtnText, active && styles.langBtnTextActive]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={startNewChat}
                hitSlop={10}
                style={styles.newChatGlassBtn}
              >
                <Ionicons name="add" size={16} color="#059669" />
                <Text style={styles.newChatGlassText}>{t('chat.newBtn')}</Text>
              </Pressable>
            </View>
          </BlurView>
          <LinearGradient
            colors={['transparent', '#A7F3D0', 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.headerAccentLine}
          />
        </View>

        {/* Kalan günlük mesaj hakkı (sunucudan gelene kadar plan limitiyle) */}
        {!quota && (
          <View style={styles.quotaWrap}>
            <View style={styles.quotaPill}>
              <Ionicons name="chatbubble-ellipses-outline" size={13} color="#047857" />
              <Text style={styles.quotaLabel}>{t('chat.quotaLabel')}</Text>
              <View style={styles.quotaTrack} />
              <Text style={styles.quotaValue}>… / {PLAN_DAILY_LIMITS[userTier]}</Text>
            </View>
          </View>
        )}
        {quota && (
          <View style={styles.quotaWrap}>
            <Pressable
              onPress={() => (quota.remaining <= 0 ? showDailyLimitAlert(quota) : undefined)}
              style={[styles.quotaPill, quota.remaining <= 0 && styles.quotaPillEmpty]}
              accessibilityLabel={`${t('chat.quotaLabel')}: ${quota.remaining} / ${quota.dailyLimit}`}
            >
              <Ionicons
                name={quota.remaining <= 0 ? 'lock-closed' : 'chatbubble-ellipses-outline'}
                size={13}
                color={quota.remaining <= 0 ? '#DC2626' : '#047857'}
              />
              <Text style={styles.quotaLabel}>{t('chat.quotaLabel')}</Text>
              <View style={styles.quotaTrack}>
                <View
                  style={[
                    styles.quotaFill,
                    {
                      width: `${Math.round((quota.remaining / quota.dailyLimit) * 100)}%`,
                      backgroundColor:
                        quota.remaining <= 0 ? '#FCA5A5' : quota.remaining / quota.dailyLimit <= 0.2 ? '#F59E0B' : '#10B981',
                    },
                  ]}
                />
              </View>
              <Text style={[styles.quotaValue, quota.remaining <= 0 && { color: '#DC2626' }]}>
                {quota.remaining} / {quota.dailyLimit}
              </Text>
            </Pressable>
            {quota.remaining <= 0 && <Text style={styles.quotaRenew}>{t('chat.quotaRenews')}</Text>}
          </View>
        )}

        {/* Plus veya Pro üye olmayan kullanıcılar için promosyon banner'ı */}
        {!isPaidMember && (
          <View style={styles.upgradeBannerWrapper}>
            <TouchableOpacity
              onPress={() => {
                setPaywallInitialTier('pro');
                setPaywallVisible(true);
              }}
              activeOpacity={0.88}
            >
              <LinearGradient
                colors={['#064E3B', '#059669']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.upgradeBanner}
              >
                <View style={styles.upgradeBannerLeft}>
                  <View style={styles.upgradeSparkleIcon}>
                    <Ionicons name="sparkles" size={15} color="#047857" />
                  </View>
                  <View style={styles.upgradeTextContainer}>
                    <Text style={styles.upgradeBannerTitle}>{t('chat.bannerTitle')}</Text>
                    <Text
                      style={styles.upgradeBannerSub}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {t('chat.bannerSub')}
                    </Text>
                  </View>
                </View>

                <View style={styles.upgradeArrowBtn}>
                  <Text style={styles.upgradeArrowText}>{t('chat.bannerInspect')}</Text>
                  <Ionicons name="chevron-forward" size={13} color="#047857" />
                </View>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        )}

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
        >
          <View style={{ flex: 1 }}>
            {messages.length === 0 ? (
              <ScrollView
                contentContainerStyle={styles.heroScrollContainer}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.heroCenterContainer}>
                  <View style={styles.heroGlowWrapper}>
                    <View style={styles.glowHaloSoft} />
                    <RotatingGlowRing />
                    <View style={styles.heroCoreStar}>
                      <Ionicons name="sparkles" size={28} color="#059669" />
                    </View>
                  </View>

                  <Text style={styles.heroGreetingText}>
                    {t('chat.heroGreeting', { name: firstName })}
                  </Text>
                  <Text style={styles.heroSubText}>{t('chat.heroSub')}</Text>

                  <View style={styles.heroSuggestions}>
                    {suggestions.map((s, idx) => (
                      <SuggestionCard key={idx} text={s} onPress={() => send(s)} />
                    ))}
                  </View>

                  <Text style={styles.healthDisclaimer}>{HEALTH_DISCLAIMER[currentLang]}</Text>
                </View>
              </ScrollView>
            ) : (
              <ScrollView
                ref={scrollRef}
                contentContainerStyle={styles.messagesScroll}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {messages.map((m, i) => (
                  <AnimatedMessageBubble
                    key={`${i}-${m.role}`}
                    role={m.role}
                    content={m.content}
                    macroSummary={m.macroSummary}
                  />
                ))}

                {isCoachThinking && (
                  <View style={styles.loadingRow}>
                    <View style={styles.loadingGlassBox}>
                      <ActivityIndicator size="small" color="#059669" />
                      <Text style={styles.loadingText}>{t('chat.thinking')}</Text>
                    </View>
                  </View>
                )}
              </ScrollView>
            )}
          </View>

          <View style={[styles.inputWrapper, { paddingBottom: isKeyboardVisible ? 6 : 100 }]}>
            <BlurView intensity={70} tint="light" style={styles.floatingInputBar}>
              <TextInput
                placeholder={t('chat.inputPlaceholder')}
                placeholderTextColor="#94A3B8"
                value={draft}
                onChangeText={setDraft}
                onSubmitEditing={() => send()}
                multiline
                style={styles.inputField}
                editable={!isCoachThinking}
              />

              <Pressable
                onPress={() => send()}
                disabled={!draft.trim() || isCoachThinking}
                style={[styles.sendButtonGlow, (!draft.trim() || isCoachThinking) && { opacity: 0.5 }]}
              >
                <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
              </Pressable>
            </BlurView>
          </View>
        </KeyboardAvoidingView>

        <Modal
          visible={historyModalVisible}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setHistoryModalVisible(false)}
        >
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('chat.historyTitle')}</Text>
              <Pressable
                onPress={() => setHistoryModalVisible(false)}
                hitSlop={12}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={22} color="#334155" />
              </Pressable>
            </View>

            <Pressable onPress={startNewChat} style={styles.modalNewChatBtn}>
              <Ionicons name="add-circle" size={22} color="#059669" />
              <Text style={styles.modalNewChatText}>{t('chat.startNewChat')}</Text>
            </Pressable>

            <ScrollView style={{ flex: 1, marginTop: 14 }}>
              {sessions.map((sess) => {
                const isSelected = sess.id === activeSessionId;
                return (
                  <View
                    key={sess.id}
                    style={[
                      styles.historyItem,
                      isSelected && styles.historyItemSelected,
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        setActiveSessionId(sess.id);
                        setHistoryModalVisible(false);
                      }}
                      style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                    >
                      <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={18}
                        color={isSelected ? '#059669' : '#64748B'}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.historyItemTitle,
                          isSelected && { color: '#059669', fontWeight: '700' },
                        ]}
                      >
                        {sess.title || t('chat.untitledChat')}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => deleteSession(sess.id)}
                      hitSlop={8}
                      style={{ padding: 4 }}
                    >
                      <Ionicons name="trash-outline" size={17} color="#94A3B8" />
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </Modal>

        <AiConsentModal
          visible={consentVisible}
          onDone={(granted) => {
            setConsentVisible(false);
            if (granted && draft.trim()) {
              setTimeout(() => send(draft), 300);
            }
          }}
        />

        <PaywallModal
          visible={paywallVisible}
          initialTier={paywallInitialTier}
          onClose={() => setPaywallVisible(false)}
          onSuccess={handleUpgradeSuccess}
        />
      </SafeAreaView>
    </View>
  );
}

function MacroNutritionCard({ summary }: { summary: MacroSummaryData }) {
  const { t } = useTranslation();
  const { items = [], total } = summary;
  if (!total) return null;

  return (
    <View style={styles.macroCardContainer}>
      <View style={styles.macroCardTopRow}>
        <View style={styles.macroCardBadge}>
          <Ionicons name="nutrition" size={12} color="#059669" />
          <Text style={styles.macroCardBadgeText}>{t('chat.nutritionSummaryBadge')}</Text>
        </View>
        <Text style={styles.macroSavedPill}>{t('chat.savedPill')}</Text>
      </View>

      {/* 4'lü Makro Grid */}
      <View style={styles.macroGridRow}>
        <View style={[styles.macroBox, styles.macroBoxCal]}>
          <Text style={styles.macroBoxLabel}>{t('chat.calLabel')}</Text>
          <Text style={[styles.macroBoxValue, { color: '#047857' }]}>
            {Math.round(total.calories)}
          </Text>
          <Text style={styles.macroBoxUnit}>kcal</Text>
        </View>

        <View style={[styles.macroBox, styles.macroBoxPro]}>
          <Text style={styles.macroBoxLabel}>{t('chat.proLabel')}</Text>
          <Text style={[styles.macroBoxValue, { color: '#0369A1' }]}>
            {Number(total.protein_g || 0).toFixed(1)}
          </Text>
          <Text style={styles.macroBoxUnit}>{t('chat.gramUnit')}</Text>
        </View>

        <View style={[styles.macroBox, styles.macroBoxCarb]}>
          <Text style={styles.macroBoxLabel}>{t('chat.carbLabel')}</Text>
          <Text style={[styles.macroBoxValue, { color: '#B45309' }]}>
            {Number(total.carbs_g || 0).toFixed(1)}
          </Text>
          <Text style={styles.macroBoxUnit}>{t('chat.gramUnit')}</Text>
        </View>

        <View style={[styles.macroBox, styles.macroBoxFat]}>
          <Text style={styles.macroBoxLabel}>{t('chat.fatLabel')}</Text>
          <Text style={[styles.macroBoxValue, { color: '#BE123C' }]}>
            {Number(total.fats_g || 0).toFixed(1)}
          </Text>
          <Text style={styles.macroBoxUnit}>{t('chat.gramUnit')}</Text>
        </View>
      </View>

      {/* Besin Kalemleri Dökümü */}
      {items.length > 0 && (
        <View style={styles.macroItemsList}>
          {items.map((item, idx) => (
            <View
              key={`${item.food_name}-${idx}`}
              style={[
                styles.macroItemRow,
                idx === items.length - 1 && { borderBottomWidth: 0, paddingBottom: 0 },
              ]}
            >
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.macroItemName} numberOfLines={1}>
                  {item.food_name}
                </Text>
                <Text style={styles.macroItemSub}>
                  P: {Number(item.protein_g || 0).toFixed(1)}g · C:{' '}
                  {Number(item.carbs_g || 0).toFixed(1)}g · F:{' '}
                  {Number(item.fats_g || 0).toFixed(1)}g
                </Text>
              </View>
              <Text style={styles.macroItemKcal}>{Math.round(item.calories || 0)} kcal</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function AnimatedMessageBubble({
  role,
  content,
  macroSummary,
}: {
  role: 'user' | 'assistant';
  content: string;
  macroSummary?: MacroSummaryData | null;
}) {
  const isUser = role === 'user';

  const slideAnim = useRef(new Animated.Value(isUser ? 14 : 18)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.96)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 280,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        friction: 8,
        tension: 75,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 8,
        tension: 75,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacityAnim, slideAnim, scaleAnim]);

  if (isUser) {
    return (
      <Animated.View
        style={[
          styles.userBubbleWrapper,
          {
            opacity: opacityAnim,
            transform: [{ translateY: slideAnim }, { scale: scaleAnim }],
          },
        ]}
      >
        <LinearGradient
          colors={['#059669', '#10B981']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.userBubbleGradient}
        >
          <Text style={styles.userBubbleText}>{content}</Text>
        </LinearGradient>
      </Animated.View>
    );
  }

  const safeContent = content || '';
  const paragraphs = safeContent.split('\n').filter((p) => p.trim().length > 0);

  return (
    <Animated.View
      style={[
        styles.assistantCardWrapper,
        {
          opacity: opacityAnim,
          transform: [{ translateY: slideAnim }, { scale: scaleAnim }],
        },
      ]}
    >
      <View style={styles.assistantCard}>
        <LinearGradient
          colors={['#A7F3D0', '#6EE7B7', '#A7F3D0']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.assistantTopAccent}
        />
        <View style={styles.assistantHeader}>
          <View style={styles.assistantIconGlow}>
            <Ionicons name="sparkles" size={13} color="#059669" />
          </View>
          <Text style={styles.assistantBadgeText}>DietCo AI</Text>
        </View>

        <View style={{ gap: 8 }}>
          {paragraphs.map((para, idx) => {
            const isBullet = para.trim().startsWith('* ') || para.trim().startsWith('- ');
            const cleanText = para.replace(/^[\*\-\•]\s*/, '').trim();

            return (
              <View key={idx} style={isBullet ? styles.bulletRow : null}>
                {isBullet && <Text style={styles.bulletSymbol}>•</Text>}
                <Text style={styles.assistantBodyText}>
                  {renderFormattedText(cleanText)}
                </Text>
              </View>
            );
          })}
        </View>

        {macroSummary && <MacroNutritionCard summary={macroSummary} />}
      </View>
    </Animated.View>
  );
}

function renderFormattedText(text: string) {
  const parts = text.split(/(\*\*\*.*?\*\*\*|\*\*.*?\*\*)/g);

  return parts.map((part, index) => {
    if (part.startsWith('***') && part.endsWith('***')) {
      return (
        <Text key={index} style={styles.highlightText}>
          {part.slice(3, -3)}
        </Text>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <Text key={index} style={styles.boldText}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    return part.replace(/\*/g, '');
  });
}

const styles = StyleSheet.create({
  rootContainer: { flex: 1, backgroundColor: '#F8FAFC' },
  auroraOrb: { position: 'absolute', borderRadius: 999 },
  fillRounded: { flex: 1, borderRadius: 999 },
  orbTopRight: { top: -height * 0.12, right: -width * 0.25, width: width * 1.35, height: width * 1.35 },
  orbMidLeft: { top: height * 0.28, left: -width * 0.35, width: width * 1.25, height: width * 1.25 },
  orbBottomRight: { bottom: -height * 0.1, right: -width * 0.2, width: width * 1.2, height: width * 1.2 },
  orbCenterSmall: { top: height * 0.42, left: width * 0.2, width: width * 0.7, height: width * 0.7 },
  lightSweep: { position: 'absolute', top: 0, bottom: 0, width: width * 0.5 },

  headerShadowWrap: {
    zIndex: 100,
    elevation: 100,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
  },
  headerGlass: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: 'rgba(255,255,255,0.72)',
    overflow: 'hidden',
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  headerAccentLine: { height: 1.5, width: '100%' },
  headerCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(248, 250, 252, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modelBadgeGlass: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(248, 250, 252, 0.9)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  onlinePulsingDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#10B981',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 4,
  },
  modelBadgeText: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  proMiniPill: {
    backgroundColor: '#059669',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 6,
    marginLeft: 2,
  },
  proMiniText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  freeMiniPill: { backgroundColor: '#E2E8F0' },
  freeMiniText: { color: '#475569' },
  proGoldPill: { backgroundColor: '#F5C451' },
  proGoldText: { color: '#5B3B00' },

  headerProCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#059669',
    paddingHorizontal: 9,
    paddingVertical: 5.5,
    borderRadius: 14,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  headerProCtaText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },

  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 2.5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  langBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 11,
  },
  langBtnActive: {
    backgroundColor: '#ECFDF5',
  },
  langBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  langBtnTextActive: {
    color: '#059669',
    fontWeight: '900',
  },

  newChatGlassBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    gap: 3,
  },
  newChatGlassText: { fontSize: 12, fontWeight: '700', color: '#059669' },
  healthDisclaimer: {
    marginTop: 18,
    paddingHorizontal: 18,
    fontSize: 11,
    lineHeight: 16,
    color: '#94A3B8',
    textAlign: 'center',
  },
  avatarGlow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
  },
  avatarText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },

  quotaWrap: { paddingHorizontal: 14, paddingTop: 8, alignItems: 'center', zIndex: 90 },
  quotaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'stretch',
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#D1FAE5',
  },
  quotaPillEmpty: { borderColor: '#FECACA', backgroundColor: '#FFF5F5' },
  quotaLabel: { fontSize: 11.5, fontWeight: '700', color: '#475569' },
  quotaTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  quotaFill: { height: '100%', borderRadius: 3 },
  quotaValue: { fontSize: 12.5, fontWeight: '900', color: '#065F46', minWidth: 42, textAlign: 'right' },
  quotaRenew: { fontSize: 10.5, color: '#94A3B8', fontWeight: '600', marginTop: 3 },
  upgradeBannerWrapper: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 2,
    zIndex: 90,
  },
  upgradeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
    shadowColor: '#064E3B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 3,
  },
  upgradeBannerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  upgradeTextContainer: { flex: 1 },
  upgradeSparkleIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  upgradeBannerTitle: { fontSize: 12.5, fontWeight: '900', color: '#FFFFFF' },
  upgradeBannerSub: { fontSize: 10.5, color: '#A7F3D0', marginTop: 1 },
  upgradeArrowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 10,
    marginLeft: 8,
  },
  upgradeArrowText: { fontSize: 11, fontWeight: '800', color: '#047857' },

  heroScrollContainer: { flexGrow: 1, justifyContent: 'center', paddingBottom: 20 },
  heroCenterContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 10,
    zIndex: 1,
  },
  heroGlowWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
    width: 100,
    height: 100,
  },
  glowHaloSoft: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    transform: [{ scale: 1.3 }],
  },
  rotatingRing: {
    position: 'absolute',
    width: 78,
    height: 78,
    borderRadius: 39,
  },
  rotatingRingGradient: {
    flex: 1,
    borderRadius: 39,
    opacity: 0.55,
  },
  heroCoreStar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#A7F3D0',
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
  },
  heroGreetingText: {
    fontSize: 25,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  heroSubText: {
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
    paddingHorizontal: 12,
  },
  heroSuggestions: { width: '100%', marginTop: 22, gap: 10 },
  heroSuggestionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 15,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 1,
    gap: 10,
    overflow: 'hidden',
  },
  suggestionAccentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
  },
  suggestionSparkleDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroSuggestionText: { color: '#334155', fontSize: 13, fontWeight: '600', flex: 1 },
  messagesScroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24, zIndex: 1 },
  userBubbleWrapper: { flexDirection: 'row', justifyContent: 'flex-end', marginVertical: 6 },
  userBubbleGradient: {
    maxWidth: '82%',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 22,
    borderTopRightRadius: 4,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 7,
  },
  userBubbleText: { color: '#FFFFFF', fontSize: 15, lineHeight: 22, fontWeight: '500' },
  assistantCardWrapper: { marginVertical: 6, maxWidth: '92%' },
  assistantCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderTopLeftRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    shadowColor: '#064E3B',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    overflow: 'hidden',
  },
  assistantTopAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  assistantHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, marginTop: 4 },
  assistantIconGlow: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  assistantBadgeText: { fontSize: 11, fontWeight: '800', color: '#059669', letterSpacing: 0.8 },
  assistantBodyText: { fontSize: 14.5, color: '#1E293B', lineHeight: 22, flex: 1 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingLeft: 4 },
  bulletSymbol: { fontSize: 16, color: '#059669', lineHeight: 22 },
  boldText: { fontWeight: '800', color: '#0F172A' },
  highlightText: { fontWeight: '800', color: '#059669' },

  macroCardContainer: {
    marginTop: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  macroCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 9,
  },
  macroCardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  macroCardBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#059669',
    letterSpacing: 0.7,
  },
  macroSavedPill: {
    fontSize: 10,
    fontWeight: '700',
    color: '#047857',
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  macroGridRow: {
    flexDirection: 'row',
    gap: 6,
  },
  macroBox: {
    flex: 1,
    borderRadius: 11,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    borderWidth: 1,
  },
  macroBoxCal: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  macroBoxPro: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
  },
  macroBoxCarb: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  macroBoxFat: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
  },
  macroBoxLabel: {
    fontSize: 8.5,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.4,
  },
  macroBoxValue: {
    fontSize: 13.5,
    fontWeight: '900',
    marginTop: 2,
  },
  macroBoxUnit: {
    fontSize: 9,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 1,
  },
  macroItemsList: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 6,
  },
  macroItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  macroItemName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  macroItemSub: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 1,
  },
  macroItemKcal: {
    fontSize: 12,
    fontWeight: '800',
    color: '#059669',
  },

  loadingRow: { flexDirection: 'row', marginVertical: 8 },
  loadingGlassBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  loadingText: { fontSize: 13, color: '#475569', fontWeight: '500' },

  inputWrapper: { paddingHorizontal: 14, backgroundColor: 'transparent' },
  floatingInputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 28,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 8 : 6,
    borderWidth: 1.2,
    borderColor: '#CBD5E1',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 6,
    overflow: 'hidden',
  },
  inputField: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    paddingHorizontal: 4,
    maxHeight: 90,
    minHeight: 24,
  },
  sendButtonGlow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
  },
  modalContainer: { flex: 1, backgroundColor: '#F8FAFC', paddingHorizontal: 20 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalTitle: { fontSize: 19, fontWeight: '800', color: '#0F172A' },
  modalCloseBtn: { padding: 6 },
  modalNewChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 16,
    marginTop: 14,
    borderWidth: 1.5,
    borderColor: '#D1FAE5',
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  modalNewChatText: { fontSize: 15, fontWeight: '700', color: '#059669' },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    marginVertical: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  historyItemSelected: { borderColor: '#10B981', backgroundColor: '#F0FDF4' },
  historyItemTitle: { fontSize: 14.5, color: '#334155', fontWeight: '500' },
});

export default ChatScreen;