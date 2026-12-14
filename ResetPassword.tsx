import { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { t as tr } from './i18n';

// Kept until the new password is saved, so quitting mid-reset reopens this screen.
const PENDING = 'moodpals-reset-pending';
export const resetPending = async () =>
  (await AsyncStorage.getItem(PENDING).catch(() => null)) === '1';

// Opens from the password-reset email link (wellnest://reset-password?code=…). PKCE: the code only works with the
// verifier this device saved when it asked for the reset, so a link from elsewhere or another app can't sign anyone in.
export async function sessionFromResetLink(url: string | null): Promise<boolean> {
  if (!url?.startsWith('wellnest://reset-password')) return false;
  const code = new URLSearchParams(url.split('?')[1]?.split('#')[0] || '').get('code');
  if (!code) return false;
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (!error) await AsyncStorage.setItem(PENDING, '1').catch(() => {});
  return !error;
}

export default function ResetPassword({ done }: { done: () => void }) {
  const [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [email, setEmail] = useState('');
  useEffect(() => {
    void supabase.auth
      .getUser()
      .then(({ data }) => setEmail(data.user?.email || ''))
      .catch(() => {});
  }, []);
  async function save() {
    if (password.length < 8) {
      setMessage(tr('resetPassword.minCharacters'));
      return;
    }
    setBusy(true);
    setMessage('');
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setMessage(error.message || tr('resetPassword.saveError'));
    else {
      await AsyncStorage.removeItem(PENDING).catch(() => {});
      done();
    }
  }
  return (
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.panel}>
        <View style={s.tile}>
          <Ionicons name="lock-closed" size={30} color="#fff" />
        </View>
        <Text style={s.head}>{tr('resetPassword.title')}</Text>
        {email ? <Text style={s.email}>{email}</Text> : null}
        <TextInput
          style={s.input}
          placeholder={tr('resetPassword.passwordPlaceholder')}
          placeholderTextColor="#8E86A6"
          secureTextEntry
          autoComplete="new-password"
          value={password}
          onChangeText={setPassword}
          accessibilityLabel={tr('resetPassword.newPassword')}
          autoFocus
        />
        {message ? <Text style={s.message}>{message}</Text> : null}
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => void save()}
          disabled={busy}
          style={s.primary}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={s.primaryText}>{tr('resetPassword.savePassword')}</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#EAF9F1', justifyContent: 'center', padding: 22 },
  panel: {
    backgroundColor: '#fff',
    borderRadius: 28,
    padding: 22,
    gap: 14,
    alignItems: 'stretch',
    shadowColor: '#CDEBDD',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  tile: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#3AA9A1',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  head: { fontFamily: 'Fredoka_700Bold', fontSize: 26, color: '#2B1E45', textAlign: 'center' },
  input: {
    backgroundColor: '#F6FCF9',
    borderWidth: 1,
    borderColor: '#CDEBDD',
    borderRadius: 15,
    padding: 15,
    color: '#2B1E45',
    fontSize: 15,
  },
  email: { color: '#6E6488', fontSize: 15, fontWeight: '700', textAlign: 'center', marginTop: -6 },
  message: { color: '#2C8A83', fontSize: 13, textAlign: 'center' },
  primary: {
    backgroundColor: '#3AA9A1',
    borderRadius: 28,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2C8A83',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  primaryText: { color: '#fff', fontFamily: 'Fredoka_700Bold', fontSize: 18 },
});
