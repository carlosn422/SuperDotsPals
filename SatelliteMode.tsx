import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Device from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { APP_THEME as T } from './MoodMascot';
import { DurationRing } from './FamilyScreenBreak';
import {
  pickBreakApps,
  requestSatelliteAuthorization,
  satelliteAccessToken,
  satelliteRecover,
  satelliteSaveCredentials,
  satelliteReset,
  satelliteState,
  satelliteSync,
  onBreakState,
  type SatelliteState,
} from './modules/watch-link/screenBreak';
import { t as tr } from './i18n';

const URL = 'https://hzoauxxpvrgahlavxmvp.supabase.co';
const KEY = 'sb_publishable_pPPqosRo1SqwrbW-8MWURA_UxTED6Vs';
const EAS_PROJECT_ID =
  (Device.default.expoConfig?.extra as any)?.eas?.projectId ||
  '7fce274d-e6b2-4944-a9b0-ef08fa13f871';
const isPad = Platform.OS === 'ios' && (Platform as any).isPad === true;

async function pairing(body: Record<string, unknown>, token?: string) {
  const res = await fetch(URL + '/functions/v1/watch-pairing', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: KEY,
      Authorization: 'Bearer ' + (token || KEY),
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || tr('satelliteMode.genericError'));
  return json;
}

// A client that only ever uses this device's own Keychain login (no persisted session, no parent account).
function deviceClient(): SupabaseClient {
  return createClient(URL, KEY, {
    accessToken: async () => (await satelliteAccessToken()) || KEY,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  } as any);
}

export default function SatelliteMode({ onExit }: { onExit: () => void }) {
  const [state, setState] = useState<SatelliteState | null>(() => satelliteState());
  const { width } = useWindowDimensions();
  const pad = Math.max(20, (width - 560) / 2);
  const refresh = useCallback(async (reason: string) => {
    const next = await satelliteSync(reason);
    if (next) setState(next);
  }, []);
  useEffect(() => {
    const sub = onBreakState(() => setState(satelliteState()));
    return () => sub.remove();
  }, []);
  const linked = !!state?.linked;
  return (
    <SafeAreaView style={st.page}>
      <ScrollView
        contentContainerStyle={[st.body, { paddingHorizontal: pad }]}
        keyboardShouldPersistTaps="handled"
      >
        <Image
          source={require('./assets/branding/moodpals-logo.png')}
          accessibilityLabel="MoodPals"
          style={st.logo}
          resizeMode="contain"
        />
        {state?.unlinked ? (
          <Unlinked
            reason={state.reason}
            onDone={() => {
              satelliteReset();
              onExit();
            }}
          />
        ) : !linked ? (
          <Pair onPaired={(next) => setState(next)} onCancel={onExit} />
        ) : !state?.engine.authorized || !state.engine.selectionCount ? (
          <Setup state={state} onChange={() => void refresh('setup')} />
        ) : (
          <Dashboard state={state} refresh={refresh} onState={setState} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Pair({
  onPaired,
  onCancel,
}: {
  onPaired: (s: SatelliteState) => void;
  onCancel: () => void;
}) {
  const [link, setLink] = useState<{
      id: string;
      secret: string;
      code: string;
      expiresAt: string;
    } | null>(null),
    [error, setError] = useState(''),
    [now, setNow] = useState(Date.now()),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState<{ name: string; account: string | null } | null>(null);
  const installationId = satelliteState()?.installationId || '';
  const start = useCallback(async () => {
    setError('');
    setBusy(true);
    setConfirm(null);
    try {
      setLink(
        await pairing({
          action: 'start',
          kind: 'satellite',
          installationId,
          deviceType: isPad ? 'ipad' : 'iphone',
          deviceName: isPad ? tr('satelliteMode.familyIPad') : tr('satelliteMode.familyIPhone'),
        })
      );
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, [installationId]);
  useEffect(() => {
    void start();
  }, [start]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!link) return;
    let active = true;
    const t = setInterval(async () => {
      try {
        const r = await pairing({
          action: 'poll',
          id: link.id,
          secret: link.secret,
          installationId,
        });
        if (!active) return;
        if (r.status === 'confirm') {
          setConfirm({
            name: r.parentName || tr('satelliteMode.aParent'),
            account: r.parentAccount || null,
          });
          if (r.expiresAt)
            setLink((l) =>
              l && l.expiresAt !== r.expiresAt ? { ...l, expiresAt: r.expiresAt } : l
            );
          return;
        }
        if (r.status === 'declined') {
          clearInterval(t);
          setConfirm(null);
          setLink(null);
          return;
        }
        if (r.status !== 'approved' || !r.tokenHash) return;
        clearInterval(t);
        const temp = createClient(URL, KEY, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const { data, error: otp } = await temp.auth.verifyOtp({
          token_hash: r.tokenHash,
          type: 'magiclink',
        });
        if (otp || !data.session) throw new Error(tr('satelliteMode.linkFailed'));
        satelliteSaveCredentials({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          expires_at: data.session.expires_at,
        });
        await pairing(
          { action: 'complete', id: link.id, secret: link.secret },
          data.session.access_token
        ).catch(() => null);
        const next = await satelliteSync('paired');
        if (next && active) onPaired(next);
      } catch (e: any) {
        if (active) setError(e.message);
      }
    }, 3000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [link, installationId, onPaired]);
  const answer = async (accept: boolean) => {
    if (!link) return;
    setBusy(true);
    setError('');
    try {
      const r = await pairing({
        action: 'confirm',
        id: link.id,
        secret: link.secret,
        installationId,
        accept,
      });
      if (r.status === 'declined') {
        setConfirm(null);
        setLink(null);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const left = link ? Math.max(0, Math.round((Date.parse(link.expiresAt) - now) / 1000)) : 0;
  return (
    <View style={st.stack}>
      <Text style={st.title}>{tr('satelliteMode.linkTitle')}</Text>
      <Text style={st.sub}>{tr('satelliteMode.linkInstructions')}</Text>
      {confirm && link && left > 0 ? (
        <View style={st.card}>
          <Text style={st.ready}>Link to {confirm.name}’s family?</Text>
          {confirm.account ? <Text style={st.muted}>Account: {confirm.account}</Text> : null}
          <Text style={st.muted}>
            {confirm.name} entered this device’s code. Approve only if you know them: they will be
            able to start timers and pause apps on this device.
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            style={st.cta}
            disabled={busy}
            onPress={() => void answer(true)}
          >
            <Text style={st.ctaText}>{tr('satelliteMode.approve')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={st.ghost}
            disabled={busy}
            onPress={() => void answer(false)}
          >
            <Text style={st.ghostText}>{tr('satelliteMode.decline')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={st.card}>
          {busy && !link ? (
            <ActivityIndicator color={T.primary} />
          ) : link && left > 0 ? (
            <>
              <Text
                style={st.code}
                accessibilityLabel={tr('satelliteMode.codeA11y', {
                  code: link.code.split('').join(' '),
                })}
              >
                {link.code.slice(0, 3)} {link.code.slice(3)}
              </Text>
              <Text style={st.muted}>
                Expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} · Waiting
                for the parent…
              </Text>
            </>
          ) : (
            <Text style={st.muted}>
              {link ? tr('satelliteMode.codeExpired') : tr('satelliteMode.linkDeclined')}
            </Text>
          )}
        </View>
      )}
      {error ? <Text style={st.error}>{error}</Text> : null}
      {!link || left === 0 || error ? (
        <TouchableOpacity style={st.cta} onPress={() => void start()} disabled={busy}>
          <Text style={st.ctaText}>{tr('satelliteMode.showNewCode')}</Text>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity style={st.ghost} onPress={onCancel}>
        <Text style={st.ghostText}>{tr('common.cancel')}</Text>
      </TouchableOpacity>
    </View>
  );
}

function Setup({ state, onChange }: { state: SatelliteState; onChange: () => void }) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const authorize = async (kind: 'child' | 'individual') => {
    setError('');
    setBusy(true);
    try {
      if (!(await requestSatelliteAuthorization(kind)))
        setError(tr('satelliteMode.screenTimeDenied'));
    } catch {
      setError(
        kind === 'child'
          ? tr('satelliteMode.notChildAccount')
          : tr('satelliteMode.screenTimeDenied')
      );
    } finally {
      setBusy(false);
      onChange();
    }
  };
  const choose = async () => {
    setError('');
    await pickBreakApps().catch(() => null);
    onChange();
  };
  return (
    <View style={st.stack}>
      <Text style={st.title}>
        {state.deviceName || tr('satelliteMode.familyDeviceFallback')} is linked
      </Text>
      {!state.engine.authorized ? (
        <>
          <Text style={st.sub}>{tr('satelliteMode.screenTimeSetupSub')}</Text>
          <TouchableOpacity style={st.cta} disabled={busy} onPress={() => void authorize('child')}>
            <Text style={st.ctaText}>{tr('satelliteMode.childInFamilySharing')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={st.ghost}
            disabled={busy}
            onPress={() => void authorize('individual')}
          >
            <Text style={st.ghostText}>{tr('satelliteMode.thisDevice')}</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <Text style={st.sub}>{tr('satelliteMode.chooseAppsSub')}</Text>
          <TouchableOpacity style={st.cta} onPress={() => void choose()}>
            <Text style={st.ctaText}>{tr('satelliteMode.chooseApps')}</Text>
          </TouchableOpacity>
        </>
      )}
      {error ? <Text style={st.error}>{error}</Text> : null}
    </View>
  );
}

function Dashboard({
  state,
  refresh,
  onState,
}: {
  state: SatelliteState;
  refresh: (r: string) => Promise<void>;
  onState: (s: SatelliteState) => void;
}) {
  const [now, setNow] = useState(Date.now()),
    [recovering, setRecovering] = useState(false);
  const session = state.engine.session;
  const active = session?.status === 'active';
  const restricted = !!state.engine.manualLock || session?.status === 'restricted';
  const deviceId = state.deviceId;
  const client = useRef<SupabaseClient | null>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  // Foreground sync: on open, every 30 s, and when the app returns to the foreground.
  useEffect(() => {
    void refresh('open');
    const t = setInterval(() => void refresh('poll'), 30000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refresh('active');
    });
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [refresh]);
  // Realtime while open; background pushes wake the device natively when it's closed.
  useEffect(() => {
    if (!deviceId) return;
    const c = client.current || (client.current = deviceClient());
    void (async () => {
      const token = await satelliteAccessToken();
      if (token) c.realtime.setAuth(token);
    })();
    const ch = c
      .channel('satellite-' + deviceId)
      .on(
        'postgres_changes' as any,
        {
          event: '*',
          schema: 'public',
          table: 'family_device_commands',
          filter: 'device_id=eq.' + deviceId,
        },
        () => void refresh('realtime')
      )
      .subscribe();
    void (async () => {
      try {
        const token = (await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID }))
          .data;
        if (token) await c.rpc('satellite_register_push', { p_token: token });
      } catch {}
    })();
    return () => {
      void c.removeChannel(ch);
    };
  }, [deviceId, refresh]);
  const seconds = active && session ? Math.max(0, Math.round(session.deadline - now / 1000)) : 0;
  const synced = state.lastSyncAt ? Math.round((now / 1000 - state.lastSyncAt) / 60) : null;
  if (recovering)
    return (
      <Recovery
        onDone={() => {
          setRecovering(false);
          onState(satelliteState()!);
        }}
      />
    );
  return (
    <View style={st.stack}>
      <Text style={st.device}>{state.deviceName || tr('satelliteMode.familyDeviceFallback')}</Text>
      <View style={st.row}>
        <Status
          ok={state.online !== false}
          label={state.online === false ? tr('satelliteMode.offline') : tr('common.connected')}
        />
        <Status
          ok={state.engine.authorized}
          label={
            state.engine.authorized
              ? state.authKind === 'child'
                ? tr('satelliteMode.screenTimeFamilySharing')
                : tr('satelliteMode.screenTimeOn')
              : tr('satelliteMode.screenTimeOff')
          }
        />
      </View>
      {state.status === 'unlinking' ? (
        <Text style={st.muted}>{tr('satelliteMode.unlinking')}</Text>
      ) : null}
      {active && session ? (
        <View style={st.center}>
          <Text style={st.child}>{session.childName}</Text>
          <DurationRing
            minutes={Math.ceil(seconds / 60)}
            onChange={() => {}}
            min={0}
            max={Math.max(1, Math.ceil(session.grantedSeconds / 60))}
            prefix=""
          />
          <Text style={st.timer}>
            {Math.floor(seconds / 3600) > 0 ? Math.floor(seconds / 3600) + ':' : ''}
            {String(Math.floor(seconds / 60) % 60).padStart(
              Math.floor(seconds / 3600) > 0 ? 2 : 1,
              '0'
            )}
            :{String(seconds % 60).padStart(2, '0')} left
          </Text>
        </View>
      ) : (
        <View style={[st.card, st.center]}>
          <Text style={st.ready}>
            {restricted ? tr('satelliteMode.timeForBreak') : tr('satelliteMode.readyForScreenTime')}
          </Text>
          <Text style={st.muted}>
            {restricted
              ? tr('satelliteMode.appsPausedMuted')
              : tr('satelliteMode.parentStartsMuted')}
          </Text>
        </View>
      )}
      <Text style={st.muted}>
        {synced === null
          ? tr('satelliteMode.notSyncedYet')
          : synced < 1
            ? tr('satelliteMode.syncedJustNow')
            : tr('satelliteMode.syncedMinAgo', { count: synced })}
      </Text>
      <TouchableOpacity onPress={() => setRecovering(true)} style={st.linkBtn}>
        <Text style={st.link}>{tr('satelliteMode.parentRecovery')}</Text>
      </TouchableOpacity>
    </View>
  );
}

function Recovery({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState(''),
    [error, setError] = useState('');
  const submit = () => {
    const r = satelliteRecover(code);
    if (r.ok) onDone();
    else setError(r.error || tr('satelliteMode.codeDoesNotMatch'));
  };
  return (
    <View style={st.stack}>
      <Text style={st.title}>{tr('satelliteMode.parentRecovery')}</Text>
      <Text style={st.sub}>{tr('satelliteMode.parentRecoverySub')}</Text>
      <TextInput
        style={st.codeInput}
        value={code}
        onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        maxLength={6}
        accessibilityLabel={tr('satelliteMode.recoveryCode')}
      />
      {error ? <Text style={st.error}>{error}</Text> : null}
      <TouchableOpacity
        style={[st.cta, code.length !== 6 && { opacity: 0.5 }]}
        disabled={code.length !== 6}
        onPress={submit}
      >
        <Text style={st.ctaText}>{tr('satelliteMode.unlinkThisDevice')}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={st.ghost} onPress={onDone}>
        <Text style={st.ghostText}>{tr('common.cancel')}</Text>
      </TouchableOpacity>
    </View>
  );
}

function Unlinked({ reason, onDone }: { reason?: string; onDone: () => void }) {
  return (
    <View style={st.stack}>
      <Text style={st.title}>
        {reason === 'recovered'
          ? tr('satelliteMode.deviceUnlinked')
          : tr('satelliteMode.thisDeviceUnlinked')}
      </Text>
      <Text style={st.sub}>{tr('satelliteMode.pausesRemoved')}</Text>
      <TouchableOpacity style={st.cta} onPress={onDone}>
        <Text style={st.ctaText}>{tr('common.done')}</Text>
      </TouchableOpacity>
    </View>
  );
}

function Status({ ok, label }: { ok: boolean; label: string }) {
  return (
    <View style={st.pill}>
      <View style={[st.dot, { backgroundColor: ok ? '#2FB574' : '#E0A030' }]} />
      <Text style={st.pillText}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.background },
  body: { paddingVertical: 24, gap: 18, flexGrow: 1, justifyContent: 'center' },
  logo: { height: 60, width: 60 * 3, alignSelf: 'center' },
  stack: { gap: 14 },
  title: { fontSize: 28, fontWeight: '900', color: T.ink, textAlign: 'center' },
  sub: { fontSize: 15, lineHeight: 21, color: T.muted, textAlign: 'center' },
  muted: { fontSize: 13, color: T.muted, textAlign: 'center' },
  error: { fontSize: 14, color: '#C2413A', textAlign: 'center', fontWeight: '700' },
  card: {
    backgroundColor: T.surface,
    borderRadius: 20,
    padding: 20,
    gap: 10,
    borderWidth: 1,
    borderColor: T.border,
  },
  center: { alignItems: 'center', gap: 10 },
  code: { fontSize: 52, fontWeight: '900', letterSpacing: 6, color: T.ink, textAlign: 'center' },
  codeInput: {
    borderWidth: 1.5,
    borderColor: T.border,
    borderRadius: 18,
    minHeight: 64,
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 10,
    textAlign: 'center',
    color: T.ink,
    backgroundColor: '#fff',
  },
  cta: {
    backgroundColor: T.primary,
    borderRadius: 26,
    minHeight: 54,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: { color: '#fff', fontSize: 17, fontWeight: '900' },
  ghost: {
    borderRadius: 26,
    minHeight: 54,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: T.border,
    backgroundColor: '#fff',
  },
  ghostText: { fontSize: 17, fontWeight: '800', color: T.ink },
  device: { fontSize: 22, fontWeight: '900', color: T.ink, textAlign: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: T.surface,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: T.border,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pillText: { fontSize: 12, fontWeight: '700', color: T.ink },
  child: { fontSize: 26, fontWeight: '900', color: T.ink },
  timer: { fontSize: 20, fontWeight: '800', color: T.ink },
  ready: { fontSize: 22, fontWeight: '900', color: T.ink, textAlign: 'center' },
  linkBtn: { paddingVertical: 8, alignItems: 'center' },
  link: { color: T.primary, fontWeight: '800', fontSize: 13 },
});
