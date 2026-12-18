import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import SwipeSheet from './SwipeSheet';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { supabase } from './supabase';
import { signOutAndUnregister } from './PushRegistration';
import type { User } from '@supabase/supabase-js';
import { appleAvailable, appleCredential, hasApple, linkApple } from './AppleAuth';
import { openManageSubscriptions } from './PlusPaywall';
import { usePlus } from './PlusStore';
import { APP_THEME as T, CARD_EDGE } from './MoodMascot';
import { t as tr } from './i18n';

const CALM = require('./assets/mascot-animations/disgust/preview400/frame_000.png');

// Guests are Supabase anonymous users; creating an account links an email/password to the same user id, so their data and entitlements stay put.
export function useIsGuest() {
  const [guest, setGuest] = useState(false);
  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => setGuest(!!data.session?.user.is_anonymous))
      .catch(() => {});
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) => setGuest(!!s?.user.is_anonymous));
    return () => subscription.unsubscribe();
  }, []);
  return guest;
}

// tr('account.signedInAs') card at the top of Settings: name, email, how they sign in, and their plan.
export function AccountSummary({ accent, onPlus }: { accent: string; onPlus: () => void }) {
  const { isPlus } = usePlus();
  const [info, setInfo] = useState<{ name: string; email: string; apple: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || user.is_anonymous) {
        if (alive) setInfo(null);
        return;
      }
      const { data } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('id', user.id)
        .maybeSingle();
      const meta = user.user_metadata || {};
      if (alive)
        setInfo({
          name: data?.display_name || meta.full_name || meta.name || '',
          email: user.email || '',
          apple: hasApple(user.identities),
        });
    };
    void load().catch(() => {});
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      void load().catch(() => {});
    });
    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, []);
  if (!info) return null;
  const title = info.name || info.email || tr('account.yourAccount');
  return (
    <View
      accessible
      accessibilityLabel={tr('account.signedInA11y', {
        identity: title + (info.name && info.email ? ', ' + info.email : ''),
        plan: isPlus ? tr('account.planPlus') : tr('account.planFree'),
      })}
      style={a.card}
    >
      <View style={[a.avatar, { backgroundColor: accent + '22' }]}>
        <Text style={[a.initial, { color: accent }]}>{(title.trim()[0] || '?').toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={a.label}>{tr('account.signedInAs')}</Text>
        <Text numberOfLines={1} style={a.name}>
          {title}
        </Text>
        {info.name && info.email ? (
          <Text numberOfLines={1} style={a.email}>
            {info.email}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}>
          <Ionicons name={info.apple ? 'logo-apple' : 'mail-outline'} size={12} color={T.muted} />
          <Text style={a.method}>
            {info.apple ? tr('account.signInWithApple') : tr('account.emailAndPassword')}
          </Text>
        </View>
      </View>
      <TouchableOpacity
        onPress={onPlus}
        accessibilityRole="button"
        accessibilityLabel={tr('account.planA11y', {
          plan: isPlus ? tr('account.planPlus') : tr('account.planFree'),
        })}
        hitSlop={8}
        style={[a.plan, isPlus ? { backgroundColor: '#F1ECFF' } : { backgroundColor: '#F0F2F1' }]}
      >
        {isPlus ? <Ionicons name="sparkles" size={12} color="#7B5CE6" /> : null}
        <Text style={[a.planText, { color: isPlus ? '#7B5CE6' : T.muted }]}>
          {isPlus ? tr('account.planPlus') : tr('account.planFree')}
        </Text>
      </TouchableOpacity>
    </View>
  );
}
const a = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 23,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    borderWidth: 0,
    shadowColor: '#1E1432',
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontSize: 20, fontWeight: '900' },
  label: { fontSize: 11, fontWeight: '700', color: T.muted },
  name: { fontSize: 16, fontWeight: '900', color: T.ink },
  email: { fontSize: 13, color: T.muted },
  method: { fontSize: 11, color: T.muted, fontWeight: '600' },
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  planText: { fontSize: 13, fontWeight: '900' },
});

const DELETED_ITEMS = () => [
  tr('account.deleteItemProfile'),
  tr('account.deleteItemFamily'),
  tr('account.deleteItemMoodHistory'),
  tr('account.deleteItemHealthData'),
  tr('account.deleteItemCircle'),
  tr('account.deleteItemReactions'),
  tr('account.deleteItemAppleWatch'),
  tr('account.deleteItemPreferences'),
];

export function DeleteAccountScreen({ accent, onBack }: { accent: string; onBack: () => void }) {
  const { isPlus } = usePlus();
  const [user, setUser] = useState<User | null>(null),
    [password, setPassword] = useState(''),
    [typed, setTyped] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setUser(data.user));
  }, []);
  const guest = !!user?.is_anonymous,
    withPassword = !!user?.identities?.some((i) => i.provider === 'email'),
    withApple = hasApple(user?.identities);
  const ready =
    !busy &&
    !!user &&
    (guest || (typed === 'DELETE' && ((withPassword && password.length > 0) || withApple)));
  async function remove() {
    if (!ready || !user) return;
    setBusy(true);
    setError('');
    try {
      // Sign in again right before deleting; the server rejects sessions older than a few minutes.
      let appleAuthorizationCode: string | null = null;
      if (!guest) {
        if (withPassword && password) {
          const { error } = await supabase.auth.signInWithPassword({
            email: user.email || '',
            password,
          });
          if (error) throw Error(tr('account.incorrectPassword'));
        } else {
          const c = await appleCredential();
          if (!c) return;
          const { error } = await supabase.auth.signInWithIdToken({
            provider: 'apple',
            token: c.token,
            nonce: c.nonce,
          });
          if (error) throw error;
          appleAuthorizationCode = c.code;
        }
      }
      const { data, error } = await supabase.functions.invoke('delete-account', {
        body: { confirm: true, ...(appleAuthorizationCode ? { appleAuthorizationCode } : {}) },
      });
      if (error || !data?.deleted) {
        let msg = data?.error;
        if (!msg && error && 'context' in error) {
          try {
            msg = (await (error as any).context.json())?.error;
          } catch {}
        }
        throw Error(msg || tr('account.deleteErrorContact'));
      }
      await supabase.auth.signOut({ scope: 'local' });
      Alert.alert(tr('account.deletedTitle'), tr('account.deletedBody'));
    } catch (e: any) {
      setError(e.message || tr('account.deleteError'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 14 }}>
      <Back label={tr('account.backToSettings')} accent={accent} onPress={onBack} />
      <Text style={[s.title, { textAlign: 'left' }]}>{tr('account.deleteConfirmTitle')}</Text>
      <View style={s.card}>
        <Text style={[s.body, { textAlign: 'left' }]}>{tr('account.deleteListHeader')}</Text>
        {DELETED_ITEMS().map((i) => (
          <Text key={i} style={[s.body, { textAlign: 'left' }]}>
            • {i}
          </Text>
        ))}
        <Text style={[s.body, { textAlign: 'left', fontWeight: '800' }]}>
          {tr('account.deleteIrreversible')}
        </Text>
      </View>
      <View style={s.card}>
        <Text style={[s.body, { textAlign: 'left', fontWeight: '800' }]}>
          {tr('account.deleteSubscriptionNotice')}
        </Text>
        <Text style={[s.body, { textAlign: 'left' }]}>
          {isPlus ? tr('account.plusCancelNotice') : tr('account.plusManageNotice')}
        </Text>
        <TouchableOpacity accessibilityRole="button" onPress={openManageSubscriptions}>
          <Text style={{ color: accent, fontWeight: '800' }}>
            {tr('account.manageSubscription')}
          </Text>
        </TouchableOpacity>
      </View>
      {!guest && withPassword ? (
        <TextInput
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          placeholder={tr('account.yourPassword')}
          placeholderTextColor="#9690AF"
          editable={!busy}
          style={s.input}
          accessibilityLabel={tr('account.yourPassword')}
        />
      ) : null}
      {!guest && !withPassword && withApple ? (
        <Text style={[s.body, { textAlign: 'left' }]}>{tr('account.confirmWithApple')}</Text>
      ) : null}
      {!guest && withPassword && withApple ? (
        <Text style={[s.body, { textAlign: 'left' }]}>
          {tr('account.confirmWithAppleOrPassword')}
        </Text>
      ) : null}
      {guest ? null : (
        <Text style={[s.body, { textAlign: 'left', fontWeight: '700' }]}>
          {tr('account.typeDeleteToConfirm')}
        </Text>
      )}
      {guest ? null : (
        <TextInput
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="DELETE"
          placeholderTextColor="#9690AF"
          editable={!busy}
          style={s.input}
          accessibilityLabel={tr('account.typeDeleteToConfirmA11y')}
        />
      )}
      {error ? <Text style={[s.body, { color: '#D65B79' }]}>{error}</Text> : null}
      <TouchableOpacity
        accessibilityRole="button"
        disabled={!ready}
        onPress={() =>
          guest
            ? Alert.alert(tr('account.deleteGuestTitle'), tr('account.deleteGuestBody'), [
                { text: tr('common.cancel'), style: 'cancel' },
                { text: tr('common.delete'), style: 'destructive', onPress: () => void remove() },
              ])
            : void remove()
        }
        style={[s.cta, { backgroundColor: '#D65B79' }, !ready && { opacity: 0.45 }]}
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={s.ctaText}>
            {guest ? tr('account.deleteGuestAction') : tr('account.deleteAccountAction')}
          </Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

export function useAppleLink() {
  const [linked, setLinked] = useState(false),
    [available, setAvailable] = useState(false);
  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getUser();
    setLinked(hasApple(data.user?.identities));
  }, []);
  useEffect(() => {
    void refresh();
    void appleAvailable().then(setAvailable);
  }, [refresh]);
  const link = useCallback(async () => {
    try {
      if ((await linkApple()) === 'linked') {
        await refresh();
        Alert.alert(tr('account.appleLinkedTitle'), tr('account.appleLinkedBody'));
      }
    } catch (e: any) {
      Alert.alert(tr('account.linkAppleError'), e?.message || tr('common.pleaseTryAgain'));
    }
  }, [refresh]);
  return { linked, available, link };
}

function Back({ label, accent, onPress }: { label: string; accent: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" style={s.back} onPress={onPress}>
      <Ionicons name="chevron-back" size={18} color={accent} />
      <Text style={{ color: accent, fontWeight: '800' }}>{label}</Text>
    </TouchableOpacity>
  );
}

// Apple links to the current guest user, so the user id and everything saved as a guest stay the same.
function AppleContinue({ onDone, disabled }: { onDone?: () => void; disabled?: boolean }) {
  const [ok, setOk] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    void appleAvailable().then(setOk);
  }, []);
  if (!ok) return null;
  const go = async () => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      if ((await linkApple()) === 'linked') onDone?.();
    } catch (e: any) {
      Alert.alert(tr('account.signInWithApple'), e?.message || tr('account.genericError'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AppleAuthentication.AppleAuthenticationButton
      buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
      cornerRadius={28}
      style={{ height: 54, alignSelf: 'stretch', opacity: busy || disabled ? 0.6 : 1 }}
      onPress={() => void go()}
    />
  );
}

export function AccountRequired({
  accent,
  backLabel,
  onBack,
  title = tr('account.circleNeedsAccountTitle'),
  body = tr('account.circleNeedsAccountBody'),
  icon,
}: {
  accent: string;
  backLabel?: string;
  onBack?: () => void;
  onCreate: () => void;
  title?: string;
  body?: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
}) {
  return (
    <View style={{ gap: 14 }}>
      {onBack && backLabel ? <Back label={backLabel} accent={accent} onPress={onBack} /> : null}
      <View style={[s.card, { alignItems: 'center' }]}>
        {icon ? (
          <View style={[s.iconBubble, { backgroundColor: accent + '1F' }]}>
            <Ionicons name={icon} size={44} color={accent} />
          </View>
        ) : (
          <Image source={CALM} style={s.mascot} />
        )}
        <Text style={s.title}>{title}</Text>
        <Text style={s.body}>{body}</Text>
        <Text style={s.note}>{tr('account.accountKeepsData')}</Text>
      </View>
      <AppleContinue />
    </View>
  );
}

type Step = 'loading' | 'details' | 'confirm' | 'password' | 'done';

export function CreateAccountScreen({
  accent,
  onBack,
  backLabel = tr('account.backToSettings'),
}: {
  accent: string;
  onBack: () => void;
  backLabel?: string;
}) {
  const [step, setStep] = useState<Step>('loading');
  const [name] = useState(''),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');

  useEffect(() => {
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) {
        setStep('details');
        return;
      }
      if (!user.is_anonymous) {
        setStep('password');
        return;
      }
      if (user.new_email) {
        setEmail(user.new_email);
        setStep('confirm');
        return;
      }
      setStep('details');
    });
  }, []);

  const checkConfirmed = useCallback(async (showMessage: boolean) => {
    await supabase.auth.refreshSession().catch(() => {});
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user && !user.is_anonymous) {
      setMessage('');
      setStep('password');
      return;
    }
    if (showMessage) setMessage(tr('account.emailNotConfirmed'));
  }, []);

  useEffect(() => {
    if (step !== 'confirm') return;
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void checkConfirmed(false);
    });
    return () => sub.remove();
  }, [step, checkConfirmed]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await task();
    } catch (e: any) {
      setMessage(e?.message || tr('account.genericError'));
    } finally {
      setBusy(false);
    }
  }

  const sendEmail = () =>
    run(async () => {
      const mail = email.trim().toLowerCase();
      if (!mail.includes('@')) throw Error(tr('account.invalidEmail'));
      const displayName = name.trim().slice(0, 100);
      const { data, error } = await supabase.auth.updateUser({
        email: mail,
        ...(displayName ? { data: { display_name: displayName } } : {}),
      });
      if (error) {
        if (/already|registered|exists/i.test(error.message))
          throw Error(tr('account.emailAlreadyExists'));
        throw error;
      }
      if (displayName && data.user)
        await supabase
          .from('profiles')
          .update({ display_name: displayName })
          .eq('id', data.user.id);
      setEmail(mail);
      setStep(data.user && !data.user.is_anonymous ? 'password' : 'confirm');
    });

  const savePassword = () =>
    run(async () => {
      if (password.length < 8) throw Error(tr('account.passwordTooShort'));
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPassword('');
      setStep('done');
    });

  const signInInstead = () =>
    Alert.alert(tr('account.signInAnotherTitle'), tr('account.signInAnotherBody'), [
      { text: tr('common.cancel'), style: 'cancel' },
      {
        text: tr('account.signInAction'),
        style: 'destructive',
        onPress: () => void signOutAndUnregister(),
      },
    ]);

  return (
    <View style={{ gap: 14 }}>
      <Back label={backLabel} accent={accent} onPress={onBack} />
      <View style={[s.card, { alignItems: 'center' }]}>
        <Image source={CALM} style={s.mascot} />
        <Text style={s.title}>
          {step === 'done'
            ? tr('account.allSet')
            : step === 'password'
              ? tr('account.choosePassword')
              : step === 'confirm'
                ? tr('account.checkInbox')
                : tr('account.createYourAccount')}
        </Text>
        <Text style={s.body}>
          {step === 'done'
            ? tr('account.accountReadyBody')
            : step === 'password'
              ? tr('account.emailConfirmedBody')
              : step === 'confirm'
                ? tr('account.confirmationSentBody', { email })
                : tr('account.createAccountBenefits')}
        </Text>
      </View>
      {step === 'loading' ? <ActivityIndicator color={accent} /> : null}
      {step === 'details' ? (
        <>
          <AppleContinue disabled={busy} onDone={() => setStep('done')} />
        </>
      ) : null}
      {step === 'password' ? (
        <TextInput
          style={s.input}
          placeholder={tr('account.passwordPlaceholder')}
          placeholderTextColor="#94A39B"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          accessibilityLabel={tr('account.passwordLabel')}
        />
      ) : null}
      {message ? <Text style={s.message}>{message}</Text> : null}
      {step === 'password' || step === 'confirm' || step === 'done' ? (
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy}
          onPress={
            step === 'password'
              ? savePassword
              : step === 'confirm'
                ? () => void run(() => checkConfirmed(true))
                : onBack
          }
          style={[s.cta, { backgroundColor: accent }, busy && { opacity: 0.65 }]}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={s.ctaText}>
              {step === 'password'
                ? tr('account.savePassword')
                : step === 'confirm'
                  ? tr('account.confirmedMyEmail')
                  : tr('account.backToTarget', { target: backLabel })}
            </Text>
          )}
        </TouchableOpacity>
      ) : null}
      {step === 'confirm' ? (
        <View style={{ gap: 4 }}>
          <TouchableOpacity disabled={busy} onPress={sendEmail}>
            <Text style={[s.link, { color: accent }]}>{tr('account.resendEmail')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {step === 'details' ? (
        <TouchableOpacity onPress={signInInstead}>
          <Text style={[s.link, { color: accent }]}>{tr('account.alreadyHaveAccount')}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

// Members who signed up with email in older versions are asked once per launch to add Apple to the same account.
export function AppleLinkPrompt({
  paused = false,
  onShown,
}: {
  paused?: boolean;
  onShown?: (shown: boolean) => void;
}) {
  const [show, setShow] = useState(false),
    [busy, setBusy] = useState(false);
  // iOS presents one sheet at a time, so wait until the app's other sheets have finished closing.
  const [clear, setClear] = useState(!paused);
  useEffect(() => {
    if (paused) {
      setClear(false);
      return;
    }
    const t = setTimeout(() => setClear(true), 700);
    return () => clearTimeout(t);
  }, [paused]);
  const visible = show && clear;
  useEffect(() => {
    onShown?.(visible);
  }, [visible]);
  useEffect(() => {
    const t = setTimeout(() => {
      void (async () => {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user && !user.is_anonymous && !hasApple(user.identities) && (await appleAvailable()))
          setShow(true);
      })();
    }, 1500);
    return () => clearTimeout(t);
  }, []);
  const go = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if ((await linkApple()) === 'linked') {
        setShow(false);
        Alert.alert(tr('account.appleConnectedTitle'), tr('account.appleConnectedBody'));
      }
    } catch (e: any) {
      Alert.alert(tr('account.connectAppleError'), e?.message || tr('common.pleaseTryAgain'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => setShow(false)}
    >
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20,30,25,.35)' }}>
        <SwipeSheet onClose={() => setShow(false)}>
          <View
            style={[
              s.card,
              {
                alignItems: 'center',
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
                paddingBottom: 40,
                gap: 12,
              },
            ]}
          >
            <View style={[s.iconBubble, { backgroundColor: '#E3F7EE' }]}>
              <Ionicons name="logo-apple" size={44} color={T.ink} />
            </View>
            <Text style={s.title}>{tr('account.appleFromNowOnTitle')}</Text>
            <Text style={s.body}>{tr('account.appleFromNowOnBody')}</Text>
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={28}
              style={{ height: 54, alignSelf: 'stretch', opacity: busy ? 0.6 : 1 }}
              onPress={() => void go()}
            />
            <TouchableOpacity accessibilityRole="button" onPress={() => setShow(false)}>
              <Text style={[s.link, { color: T.muted }]}>{tr('account.notNow')}</Text>
            </TouchableOpacity>
          </View>
        </SwipeSheet>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  orLine: { flex: 1, height: 1, backgroundColor: T.border },
  iconBubble: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  card: { backgroundColor: T.surface, borderRadius: 20, padding: 18, gap: 8, ...CARD_EDGE },
  mascot: { width: 96, height: 96 },
  title: { fontSize: 22, fontWeight: '900', color: T.ink, textAlign: 'center' },
  body: { fontSize: 14, color: T.muted, textAlign: 'center', lineHeight: 20 },
  note: { fontSize: 12, color: T.primary, fontWeight: '800', textAlign: 'center', marginTop: 2 },
  input: {
    backgroundColor: T.surface,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 15,
    paddingHorizontal: 15,
    paddingVertical: 15,
    color: T.ink,
    fontSize: 15,
  },
  cta: { borderRadius: 28, paddingVertical: 16, alignItems: 'center' },
  ctaText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  link: { fontWeight: '800', fontSize: 13, textAlign: 'center', padding: 6 },
  message: { fontSize: 12, color: '#B4536E', textAlign: 'center', lineHeight: 18 },
});
