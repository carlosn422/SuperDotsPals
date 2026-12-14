import { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
  ActivityIndicator,
  AppState,
  BackHandler,
} from 'react-native';
import { supabase } from './supabase';
import { Image } from 'react-native';
import SuperdotMascot from './SuperdotMascot';
import Svg, { Path } from 'react-native-svg';
import * as AppleAuthentication from 'expo-apple-authentication';
import { appleAvailable, signInWithApple } from './AppleAuth';
import { t } from './i18n';
// Set before signing a guest out from onboarding so the auth screen opens on Sign in instead of Welcome.
let nextMode: 'welcome' | 'signin' = 'welcome';
export function openSignInNext() {
  nextMode = 'signin';
}
// With onBack, this is only the sign-in for members who signed up with email before Apple-only onboarding.
export default function AuthScreen({
  onLinkDevice,
  onBack,
}: { onLinkDevice?: () => void; onBack?: () => void } = {}) {
  const [appleOk, setAppleOk] = useState(false);
  useEffect(() => {
    void appleAvailable().then(setAppleOk);
  }, []);
  async function apple() {
    setMessage('');
    setLoading(true);
    try {
      await signInWithApple();
    } catch (e: any) {
      setMessage(e?.message || t('auth.appleSignInFailed'));
    } finally {
      setLoading(false);
    }
  }
  const [mode, setMode] = useState<'welcome' | 'signin' | 'signup' | 'reset'>(() => {
      const m = nextMode;
      nextMode = 'welcome';
      return onBack ? 'signin' : m;
    }),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [name, setName] = useState(''),
    [loading, setLoading] = useState(false),
    [message, setMessage] = useState('');
  useEffect(() => {
    if (!onBack) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      if (mode === 'signin') onBack();
      else {
        setMode('signin');
        setMessage('');
      }
      return true;
    });
    return () => h.remove();
  }, [onBack, mode]);
  const [waitingForConfirmation, setWaitingForConfirmation] = useState(false);
  const currentCredentials = useRef<{ email: string; password: string } | null>(null);
  const checking = useRef(false);
  async function completeConfirmation(showError = true) {
    if (checking.current) return;
    const credentials = currentCredentials.current;
    if (!credentials) {
      setMode('signin');
      return;
    }
    checking.current = true;
    try {
      const { error } = await supabase.auth.signInWithPassword(credentials);
      if (error && showError) setMessage(t('auth.confirmationPending'));
      if (!error) {
        currentCredentials.current = null;
        setWaitingForConfirmation(false);
      }
    } catch {
      if (showError) setMessage(t('auth.unableToCheckAccount'));
    } finally {
      checking.current = false;
    }
  }
  useEffect(() => {
    const listener = AppState.addEventListener('change', (status) => {
      if (status === 'active' && currentCredentials.current) void completeConfirmation(false);
    });
    return () => listener.remove();
  }, []);
  async function startAsGuest() {
    setMessage('');
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInAnonymously();
      if (error) {
        setMode('signin');
        setMessage(t('auth.guestUnavailable'));
      }
    } finally {
      setLoading(false);
    }
  }
  async function submit() {
    setMessage('');
    setLoading(true);
    try {
      const mail = email.trim().toLowerCase();
      if (!mail.includes('@')) throw Error(t('auth.invalidEmail'));
      if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(mail, {
          redirectTo: 'wellnest://reset-password',
        });
        if (error) throw error;
        setMessage(t('auth.resetLinkSent'));
        return;
      }
      if (password.length < 8) throw Error(t('auth.passwordTooShort'));
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: mail,
          password,
          options: { data: { display_name: name.trim().slice(0, 100) } },
        });
        if (error) throw error;
        if (data.session) {
          setMessage(t('auth.accountReady'));
        } else {
          currentCredentials.current = { email: mail, password };
          setWaitingForConfirmation(true);
          setMode('signin');
          setMessage(t('auth.checkInbox'));
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: mail, password });
        if (error) throw error;
      }
    } catch (e: any) {
      setMessage(e.message || t('auth.genericError'));
    } finally {
      setLoading(false);
    }
  }
  // An iPad is only ever a family device: its welcome offers linking, never an account.
  const linkOnly = Platform.OS === 'ios' && Platform.isPad && !!onLinkDevice;
  if (mode === 'welcome' || linkOnly)
    return (
      <View style={s.welcomePage}>
        <View style={s.welcomeBrand}>
          <View style={s.welcomeWordmark}>
            <Svg width={34} height={40} viewBox="0 0 34 40">
              <Path d="M 20 13 L 7 2" stroke="#F59FCF" strokeWidth="7" strokeLinecap="round" />
              <Path d="M 14 25 L 3 29" stroke="#83B6FF" strokeWidth="7" strokeLinecap="round" />
            </Svg>
            <Text style={s.welcomeLogo}>
              Mood<Text style={s.logoMint}>Pals</Text>
            </Text>
            <Svg width={36} height={40} viewBox="0 0 36 40">
              <Path d="M 7 14 L 23 2" stroke="#FFD15D" strokeWidth="7" strokeLinecap="round" />
              <Path d="M 16 28 L 32 23" stroke="#FFB86B" strokeWidth="7" strokeLinecap="round" />
            </Svg>
          </View>
          <Text style={s.welcomeTagline}>A kinder you,{'\n'}brighter days. 🌈</Text>
        </View>
        <View style={s.welcomeArt}>
          <Image
            source={require('./assets/branding/moodpals-welcome.png')}
            style={{ width: '100%', height: '100%' }}
            resizeMode="contain"
            accessibilityLabel={t('auth.heroImageA11y')}
          />
        </View>
        {linkOnly ? (
          <View style={s.welcomeActions}>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={onLinkDevice}
              style={s.welcomePrimary}
            >
              <Text style={s.welcomePrimaryText}>{t('auth.linkAsFamilyDevice')}</Text>
            </TouchableOpacity>
            <Text style={s.linkNote}>{t('auth.linkDeviceInstruction')}</Text>
          </View>
        ) : (
          <View style={s.welcomeActions}>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => void startAsGuest()}
              disabled={loading}
              style={[s.welcomePrimary, loading && { opacity: 0.7 }]}
            >
              {loading ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text style={s.welcomePrimaryText}>{t('auth.getStarted')}</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setMode('signin')}
              style={s.welcomeSecondary}
            >
              <Text style={s.welcomeSecondaryText}>{t('auth.alreadyHaveAccount')}</Text>
            </TouchableOpacity>
            {onLinkDevice ? (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={onLinkDevice}
                style={s.secondaryAction}
              >
                <Text style={s.link}>{t('auth.linkAsFamilyDevice')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </View>
    );
  return (
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={s.brand}>
          {mode !== 'signin' ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t('auth.backToSignIn')}
              onPress={() => {
                setMode('signin');
                setMessage('');
              }}
              style={s.authBack}
            >
              <Text style={s.authBackText}>{t('auth.backArrow')}</Text>
            </TouchableOpacity>
          ) : onBack ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              onPress={onBack}
              style={s.authBack}
            >
              <Text style={s.authBackText}>{t('auth.backArrow')}</Text>
            </TouchableOpacity>
          ) : null}
          {onBack ? null : (
            <>
              <Text style={s.logo}>
                Mood<Text style={s.logoMint}>Pals</Text>
              </Text>
              <Text style={s.tagline}>{t('auth.tagline')}</Text>
            </>
          )}
        </View>
        <View style={s.hero}>
          <View style={s.heroGlow} />
          <View style={s.mascot}>
            <SuperdotMascot id={onBack ? 'calm' : 'joyful'} size={154} />
          </View>
          <Text style={s.heroCaption}>{t('auth.heroCaption')}</Text>
        </View>
        <View style={s.panel}>
          <Text style={s.head}>
            {mode === 'signin'
              ? t('auth.welcomeBack')
              : mode === 'signup'
                ? t('auth.signUpTitle')
                : t('auth.resetPasswordTitle')}
          </Text>
          <Text style={s.desc}>
            {mode === 'signin'
              ? t('auth.signInSubtitle')
              : mode === 'signup'
                ? t('auth.signUpSubtitle')
                : t('auth.resetSubtitle')}
          </Text>
          {mode === 'signup' ? (
            <TextInput
              style={s.input}
              placeholder={t('auth.yourName')}
              placeholderTextColor="#9690AF"
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              accessibilityLabel={t('auth.yourName')}
            />
          ) : null}
          <TextInput
            style={s.input}
            placeholder={t('auth.email')}
            placeholderTextColor="#9690AF"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            accessibilityLabel={t('auth.email')}
          />
          {mode !== 'reset' ? (
            <TextInput
              style={s.input}
              placeholder={t('auth.passwordPlaceholder')}
              placeholderTextColor="#9690AF"
              secureTextEntry
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChangeText={setPassword}
              accessibilityLabel={t('auth.password')}
            />
          ) : null}
          {message ? <Text style={s.message}>{message}</Text> : null}
          <TouchableOpacity
            accessibilityRole="button"
            onPress={submit}
            disabled={loading}
            style={[s.primary, loading && { opacity: 0.65 }]}
          >
            {loading ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={s.primaryText}>
                {mode === 'signin'
                  ? t('auth.signInButton')
                  : mode === 'signup'
                    ? t('auth.createAccountButton')
                    : t('auth.sendResetEmailButton')}
              </Text>
            )}
          </TouchableOpacity>
          {mode === 'signin' && waitingForConfirmation ? (
            <TouchableOpacity onPress={() => void completeConfirmation()} style={s.confirmButton}>
              <Text style={s.confirmText}>{t('auth.confirmedEmailContinue')}</Text>
            </TouchableOpacity>
          ) : null}
          {mode !== 'reset' && appleOk && !onBack ? (
            <>
              <View style={s.orRow}>
                <View style={s.orLine} />
                <Text style={s.orText}>{t('auth.or')}</Text>
                <View style={s.orLine} />
              </View>
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={
                  mode === 'signup'
                    ? AppleAuthentication.AppleAuthenticationButtonType.SIGN_UP
                    : AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN
                }
                buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={17}
                style={{ height: 54, width: '100%', opacity: loading ? 0.6 : 1 }}
                onPress={() => {
                  if (!loading) void apple();
                }}
              />
            </>
          ) : null}
          {mode === 'signin' ? (
            <TouchableOpacity
              onPress={() => {
                setMode('reset');
                setMessage('');
              }}
              style={s.secondaryAction}
            >
              <Text style={s.link}>{t('auth.forgotPassword')}</Text>
            </TouchableOpacity>
          ) : null}
          {mode === 'signin' && onLinkDevice && !onBack ? (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={onLinkDevice}
              style={s.secondaryAction}
            >
              <Text style={s.link}>{t('auth.linkAsFamilyDevice')}</Text>
            </TouchableOpacity>
          ) : null}
          {mode !== 'signin' ? (
            <TouchableOpacity
              onPress={() => {
                setMode('signin');
                setMessage('');
              }}
              style={s.secondaryAction}
            >
              <Text style={s.link}>{t('auth.backToSignIn')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={s.foot}>{t('auth.privacyNote')}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  welcomePage: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 26,
    paddingTop: 65,
    paddingBottom: 36,
  },
  welcomeBrand: { alignItems: 'center', gap: 22, marginTop: 14 },
  welcomeWordmark: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  welcomeLogo: { fontSize: 39, fontWeight: '900', letterSpacing: -2, color: '#32217D' },
  linkNote: { fontSize: 15, lineHeight: 21, color: '#7260A6', textAlign: 'center', marginTop: 12 },
  welcomeTagline: {
    fontSize: 21,
    fontWeight: '700',
    lineHeight: 28,
    color: '#7260A6',
    textAlign: 'center',
  },
  welcomeArt: {
    flex: 1,
    minHeight: 260,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  welcomeGlowLeft: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: '#F4E8FF',
    left: -105,
    top: '23%',
  },
  welcomeGlowRight: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: '#DDFBF4',
    right: -125,
    bottom: '15%',
  },
  welcomeBuddyBack: { position: 'absolute', left: '9%', top: '21%' },
  welcomeBuddyFront: { position: 'absolute', right: '7%', top: '37%' },
  welcomeActions: { gap: 14, paddingBottom: 10 },
  welcomePrimary: {
    backgroundColor: '#8466ED',
    borderRadius: 28,
    paddingVertical: 18,
    alignItems: 'center',
    shadowColor: '#5F49AA',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  welcomePrimaryText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  welcomeSecondary: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CFC5EA',
    borderWidth: 1.4,
    borderRadius: 28,
    paddingVertical: 17,
    alignItems: 'center',
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  welcomeSecondaryText: { color: '#55468B', fontSize: 15, fontWeight: '700' },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 2 },
  orLine: { flex: 1, height: 1, backgroundColor: '#CDEBDD' },
  orText: { color: '#9690AF', fontWeight: '700', fontSize: 12 },
  authBack: { alignSelf: 'flex-start', paddingVertical: 7, paddingHorizontal: 4 },
  authBackText: { color: '#3AA9A1', fontWeight: '800', fontSize: 13 },
  page: { flex: 1, backgroundColor: '#EAF9F1' },
  content: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 50,
    paddingBottom: 34,
    justifyContent: 'center',
    gap: 19,
  },
  brand: { alignItems: 'center', gap: 5 },
  logo: { fontSize: 34, fontWeight: '900', letterSpacing: -1.5, color: '#39217A' },
  logoMint: { color: '#19B7AA' },
  tagline: { fontSize: 12, fontWeight: '600', color: '#77719C' },
  hero: {
    height: 205,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#B5E8D0',
    borderRadius: 32,
    overflow: 'hidden',
    marginTop: 4,
  },
  heroGlow: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: '#CFEFDF',
    right: -60,
    bottom: -120,
  },
  mascot: { alignItems: 'center', justifyContent: 'center' },
  heroCaption: { fontSize: 12, fontWeight: '700', color: '#2B1E45', marginTop: -3 },
  panel: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 22,
    borderWidth: 1,
    borderColor: '#CDEBDD',
    gap: 12,
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  head: {
    fontSize: 27,
    fontFamily: 'Fredoka_700Bold',
    color: '#2B1E45',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  desc: { color: '#777198', textAlign: 'center', fontSize: 13, lineHeight: 19, marginBottom: 8 },
  input: {
    backgroundColor: '#F6FCF9',
    borderWidth: 1,
    borderColor: '#CDEBDD',
    borderRadius: 15,
    paddingHorizontal: 15,
    paddingVertical: 15,
    color: '#291D56',
    fontSize: 15,
  },
  primary: {
    backgroundColor: '#3AA9A1',
    paddingVertical: 17,
    borderRadius: 17,
    alignItems: 'center',
    marginTop: 6,
    shadowColor: '#2C8A83',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  primaryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  secondaryAction: { paddingVertical: 5, alignItems: 'center' },
  link: { color: '#3AA9A1', textAlign: 'center', fontWeight: '800', fontSize: 13 },
  message: { color: '#2C8A83', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  confirmButton: {
    backgroundColor: '#E3F7EE',
    padding: 14,
    borderRadius: 16,
    alignItems: 'center',
    shadowColor: '#ABA7B7',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  confirmText: { color: '#2C8A83', fontSize: 13, fontWeight: '800' },
  foot: {
    color: '#8D87A8',
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 17,
    paddingHorizontal: 12,
  },
});
