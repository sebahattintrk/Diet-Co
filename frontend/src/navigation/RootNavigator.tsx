import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useUserStore } from '@/store/userStore';
import { TabNavigator } from './TabNavigator';
import { AuthScreen } from '@/screens/AuthScreen';
import { AiConsentModal } from '@/components/AiConsentModal';

export type RootStackParamList = {
  Auth: undefined;
  Main: undefined;
  ExerciseDetail: { id: string };
  [key: string]: object | undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const CONSENT_DISMISSED_KEY = (uid: number) => `@dietco_ai_consent_dismissed_${uid}`;

export function RootNavigator() {
  const token = useUserStore((s) => s.token);
  const hydrated = useUserStore((s) => s.hydrated);
  const hydrate = useUserStore((s) => s.hydrate);
  const user = useUserStore((s) => s.user);
  const refreshMe = useUserStore((s) => s.refreshMe);
  const [consentVisible, setConsentVisible] = useState(false);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Oturum açıldığında sunucudaki güncel profili al (tier, ai_consent_at)
  useEffect(() => {
    if (token) refreshMe();
  }, [token, refreshMe]);

  // Üçüncü taraf AI rızası verilmemişse (ve bu oturumda ertelenmemişse) izin ekranını göster
  useEffect(() => {
    let active = true;
    (async () => {
      if (!token || !user?.id || user.ai_consent_at) {
        if (active) setConsentVisible(false);
        return;
      }
      const dismissed = await AsyncStorage.getItem(CONSENT_DISMISSED_KEY(user.id));
      const dismissedRecently = dismissed && Date.now() - Number(dismissed) < 24 * 60 * 60 * 1000;
      if (active) setConsentVisible(!dismissedRecently);
    })();
    return () => {
      active = false;
    };
  }, [token, user?.id, user?.ai_consent_at]);

  if (!hydrated) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F8FAF8' }}>
        <ActivityIndicator size="large" color="#059669" />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!token ? (
          <Stack.Screen name="Auth" component={AuthScreen} />
        ) : (
          <Stack.Screen name="Main" component={TabNavigator} />
        )}
      </Stack.Navigator>
      <AiConsentModal
        visible={consentVisible}
        onDone={async (granted) => {
          setConsentVisible(false);
          if (!granted && user?.id) {
            await AsyncStorage.setItem(CONSENT_DISMISSED_KEY(user.id), String(Date.now()));
          }
        }}
      />
    </NavigationContainer>
  );
}
