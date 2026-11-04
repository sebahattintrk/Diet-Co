// frontend/src/components/CouponModal.tsx
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  Alert,
  StyleSheet,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '@/api/client';
import { useUserStore } from '@/store/userStore';

interface CouponModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function CouponModal({ visible, onClose, onSuccess }: CouponModalProps) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const user = useUserStore((s: any) => s.user);
  const setUser = useUserStore((s: any) => s.setUser);
  const setPremium = useUserStore((s: any) => s.setPremium);

  const handleRedeem = async () => {
    if (!code.trim()) {
      Alert.alert('Uyarı', 'Lütfen bir kupon kodu girin.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/api/coupon/redeem', {
        code: code.trim(),
        userId: user?.id,
      });

      if (res.data?.success) {
        if (res.data.user && typeof setUser === 'function') {
          setUser(res.data.user);
        }
        if (typeof setPremium === 'function') {
          await setPremium();
        }
        useUserStore.setState((prev: any) => ({
          user: { ...prev.user, is_premium: true },
        }));

        Alert.alert('Tebrikler! 🎉', res.data.message);
        setCode('');
        onClose();
        if (onSuccess) onSuccess();
      }
    } catch (err: any) {
      const msg = err?.response?.data?.error || 'Kupon uygulanamadı.';
      Alert.alert('Hata', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons name="gift-outline" size={26} color="#059669" />
          </View>
          <Text style={styles.title}>Kupon Kodu Kullan</Text>
          <Text style={styles.desc}>Promosyon kodunu girerek PRO üyeliği ücretsiz aktif et.</Text>

          <TextInput
            placeholder="Örn: DIETCOPRO"
            placeholderTextColor="#94A3B8"
            value={code}
            onChangeText={(t) => setCode(t.toUpperCase())}
            autoCapitalize="characters"
            style={styles.input}
            editable={!loading}
          />

          <View style={styles.btnRow}>
            <Pressable onPress={onClose} style={styles.cancelBtn} disabled={loading}>
              <Text style={styles.cancelBtnText}>Vazgeç</Text>
            </Pressable>
            <Pressable onPress={handleRedeem} style={styles.applyBtn} disabled={loading}>
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.applyBtnText}>Uygula</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.65)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 360, backgroundColor: '#FFFFFF', borderRadius: 24, padding: 22, alignItems: 'center' },
  iconWrap: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  title: { fontSize: 18, fontWeight: '800', color: '#0F172A', marginBottom: 4 },
  desc: { fontSize: 13, color: '#64748B', textAlign: 'center', marginBottom: 16 },
  input: { width: '100%', height: 48, borderWidth: 1.5, borderColor: '#CBD5E1', borderRadius: 14, paddingHorizontal: 16, fontSize: 16, fontWeight: '700', textAlign: 'center', letterSpacing: 2, marginBottom: 16, color: '#0F172A', backgroundColor: '#F8FAFC' },
  btnRow: { flexDirection: 'row', gap: 10, width: '100%' },
  cancelBtn: { flex: 1, height: 46, borderRadius: 14, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  cancelBtnText: { fontSize: 14, fontWeight: '700', color: '#64748B' },
  applyBtn: { flex: 1, height: 46, borderRadius: 14, backgroundColor: '#059669', alignItems: 'center', justifyContent: 'center' },
  applyBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});