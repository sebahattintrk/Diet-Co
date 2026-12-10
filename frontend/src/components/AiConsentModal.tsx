// frontend/src/components/AiConsentModal.tsx
// App Store Review Guideline 5.1.2(i): Kişisel veriler üçüncü taraf yapay zekâ ile paylaşılmadan
// önce açıkça bildirilmeli ve kullanıcıdan AÇIK izin alınmalı.
import React, { useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Linking, ScrollView, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import { useUserStore } from '@/store/userStore';
import { AI_DATA_SHARING, HEALTH_DISCLAIMER, LEGAL_URLS } from '@/constants/legal';

interface Props {
  visible: boolean;
  onDone: (granted: boolean) => void;
}

export function AiConsentModal({ visible, onDone }: Props) {
  const { i18n } = useTranslation();
  const lang: 'tr' | 'en' = String(i18n.language || 'tr').startsWith('en') ? 'en' : 'tr';
  const c = AI_DATA_SHARING[lang];
  const setUser = useUserStore((s) => s.setUser);
  const [saving, setSaving] = useState(false);

  const submit = async (granted: boolean) => {
    setSaving(true);
    try {
      const res = await api.post('/api/auth/ai-consent', { granted });
      if (res.data?.user) await setUser(res.data.user);
      onDone(granted);
    } catch (err: any) {
      Alert.alert(lang === 'en' ? 'Error' : 'Hata', err?.message || (lang === 'en' ? 'Could not save.' : 'Kaydedilemedi.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => onDone(false)}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons name="shield-checkmark" size={28} color="#059669" />
          </View>
          <Text style={styles.title}>{c.title}</Text>
          <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
            <Text style={styles.body}>{c.body}</Text>
            <Text style={styles.disclaimer}>{HEALTH_DISCLAIMER[lang]}</Text>
            <TouchableOpacity onPress={() => Linking.openURL(LEGAL_URLS.privacy)}>
              <Text style={styles.link}>{c.privacyLink}</Text>
            </TouchableOpacity>
          </ScrollView>

          <TouchableOpacity style={[styles.primary, saving && { opacity: 0.7 }]} disabled={saving} onPress={() => submit(true)}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{c.accept}</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondary} disabled={saving} onPress={() => onDone(false)}>
            <Text style={styles.secondaryText}>{c.decline}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 22 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 22 },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 12,
  },
  title: { fontSize: 19, fontWeight: '900', color: '#0F172A', textAlign: 'center', marginBottom: 12 },
  body: { fontSize: 14, lineHeight: 21, color: '#334155' },
  disclaimer: { fontSize: 12, lineHeight: 18, color: '#64748B', marginTop: 12 },
  link: { fontSize: 13, color: '#059669', fontWeight: '800', marginTop: 12, textDecorationLine: 'underline' },
  primary: { backgroundColor: '#059669', borderRadius: 16, paddingVertical: 14, alignItems: 'center', marginTop: 18 },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  secondary: { paddingVertical: 12, alignItems: 'center' },
  secondaryText: { color: '#64748B', fontSize: 14, fontWeight: '700' },
});

export default AiConsentModal;
