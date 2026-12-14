import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import WiggleLogo from './WiggleLogo';
import { Session } from '@supabase/supabase-js';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { supabase } from './supabase';
import './HealthBackground';
import AuthScreen from './AuthScreen';
import MainApp from './MainApp';
import Onboarding from './Onboarding';
import Intro from './Intro';
import { Platform, Linking } from 'react-native';
import ResetPassword, { resetPending, sessionFromResetLink } from './ResetPassword';
import { PlusProvider } from './PlusStore';
import { PlusPaywallSheet } from './PlusPaywall';
import SatelliteMode from './SatelliteMode';
import { loadLang, useLang } from './i18n';
import { sendLanguageToWatch } from './modules/watch-link';
import { publishWidgetLanguage } from './WidgetBridge';
import { satelliteState, screenBreakSupported } from './modules/watch-link/screenBreak';
export default function App() {
  // Re-render everything when the language changes in Settings or the pal picker.
  const lang = useLang();
  useEffect(() => {
    void loadLang();
  }, []);
  useEffect(() => {
    if (Platform.OS === 'ios') {
      sendLanguageToWatch(lang);
      publishWidgetLanguage(lang);
    }
  }, [lang]);
  const [editingProfile, setEditingProfile] = useState(false);
  // Satellite mode: a family iPad / spare iPhone linked to a parent. It never shows the parent's account.
  const [satellite, setSatellite] = useState(() => !!satelliteState()?.linked);
  const [emailSignIn, setEmailSignIn] = useState(false),
    [resetting, setResetting] = useState(false);
  useEffect(() => {
    const open = (url: string | null) => {
      void sessionFromResetLink(url)
        .then((ok) => {
          if (ok) {
            setEmailSignIn(false);
            setResetting(true);
          }
        })
        .catch(() => {});
    };
    void resetPending().then((p) => {
      if (p) setResetting(true);
    });
    void Linking.getInitialURL().then(open);
    const sub = Linking.addEventListener('url', (e) => open(e.url));
    return () => sub.remove();
  }, []);
  const [session, setSession] = useState<Session | null>(null),
    [ready, setReady] = useState(false),
    [onboarded, setOnboarded] = useState<boolean | null>(null),
    [theme, setTheme] = useState('grape'),
    [selectedCompanion, setSelectedCompanion] = useState('bloop'),
    [introDone, setIntroDone] = useState(false);
  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        setSession(data.session);
        setReady(true);
      })
      .catch(() => setReady(true));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    let active = true;
    if (!session?.user) {
      setOnboarded(null);
      setEditingProfile(false);
      return;
    }
    setOnboarded(null);
    (async () => {
      const [{ data: p, error: e1 }, { data: t, error: e2 }] = await Promise.all([
        supabase
          .from('profiles')
          .select('onboarding_completed_at')
          .eq('id', session.user.id)
          .maybeSingle(),
        supabase
          .from('user_settings')
          .select('theme,companion')
          .eq('user_id', session.user.id)
          .maybeSingle(),
      ]);
      if (!active) return;
      if (e1 || e2) {
        console.warn('Onboarding lookup failed:', e1?.message || e2?.message);
        setOnboarded(false);
        return;
      }
      setOnboarded(!!p?.onboarding_completed_at);
      setTheme(t?.theme || 'grape');
      setSelectedCompanion(t?.companion || 'bloop');
    })();
    return () => {
      active = false;
    };
  }, [session?.user.id]);
  useEffect(() => {
    if (!session?.user) return;
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void (async () => {
        const { data, error } = await supabase
          .from('user_settings')
          .select('theme,companion')
          .eq('user_id', session.user.id)
          .maybeSingle();
        if (error || !data) return;
        setTheme(data.theme || 'grape');
        setSelectedCompanion(data.companion || 'bloop');
      })();
    });
    return () => listener.remove();
  }, [session?.user.id]);
  async function complete() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase
      .from('user_settings')
      .select('theme,companion')
      .eq('user_id', user.id)
      .maybeSingle();
    setTheme(data?.theme || 'grape');
    setSelectedCompanion(data?.companion || 'bloop');
    setOnboarded(true);
    setEditingProfile(false);
  }
  if (resetting && session)
    return (
      <SafeAreaProvider>
        <ResetPassword done={() => setResetting(false)} />
      </SafeAreaProvider>
    );
  if (satellite)
    return (
      <SafeAreaProvider>
        <SatelliteMode onExit={() => setSatellite(false)} />
      </SafeAreaProvider>
    );
  return (
    <SafeAreaProvider>
      {!introDone || !ready || (session && onboarded === null) ? (
        <WiggleLogo onDone={() => setIntroDone(true)} />
      ) : session ? (
        editingProfile ? (
          <Onboarding
            editing
            onCancel={() => setEditingProfile(false)}
            done={() => void complete()}
          />
        ) : !onboarded ? (
          <PlusProvider>
            <Intro signedIn done={() => void complete()} />
          </PlusProvider>
        ) : (
          <PlusProvider>
            <MainApp
              selectedTheme={theme}
              selectedCompanion={selectedCompanion}
              onEditProfile={() => setEditingProfile(true)}
              onThemeChanged={(nextTheme, nextCompanion) => {
                setTheme(nextTheme);
                setSelectedCompanion(nextCompanion);
              }}
            />
            <PlusPaywallSheet />
          </PlusProvider>
        )
      ) : Platform.OS === 'ios' && Platform.isPad ? (
        <AuthScreen onLinkDevice={screenBreakSupported ? () => setSatellite(true) : undefined} />
      ) : emailSignIn ? (
        <AuthScreen onBack={() => setEmailSignIn(false)} />
      ) : (
        <Intro
          signedIn={false}
          onEmail={() => setEmailSignIn(true)}
          onLinkDevice={screenBreakSupported ? () => setSatellite(true) : undefined}
        />
      )}
    </SafeAreaProvider>
  );
}
