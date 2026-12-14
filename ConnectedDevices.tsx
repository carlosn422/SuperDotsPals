import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StyleSheet,
  TextInput,
  AppState,
  Modal,
  ScrollView,
} from 'react-native';
import { CARD_EDGE } from './MoodMascot';
import { supabase } from './supabase';
import { useIsGuest } from './Account';
import { familyProfilesChanged, shortProfileName } from './FamilyWatches';
import { usePlus } from './PlusStore';
import {
  getPendingWatchPairing,
  onWatchPairingRequest,
  requestWatchPairing,
} from './modules/watch-link';
import { WatchSetupCard, useWatchSetup } from './WatchSetupStatus';
import { SettingsItem } from './SettingsComponents';
import WatchShareGroup from './WatchShareGroup';
import { Ionicons } from '@expo/vector-icons';
import {
  COLOR_NOTE,
  SectionHeader,
  WATCH_CARD,
  WATCH_DANGER,
  WATCH_HERO,
  WATCH_ROW,
  WatchColor,
  WatchColorGrid,
  WatchColorSheet,
  WatchImage,
  WatchRow,
  colorName,
  isWatchColor,
} from './WatchArt';
import { t as tr } from './i18n';

type Device = {
  id: string;
  name: string;
  platform: string;
  linked_at: string;
  last_seen_at: string | null;
  revoked_at: string | null;
  watch_color: string | null;
};
type Pending = { action: 'self' } | { action: 'approve_code'; code: string };
const purple = '#6953CA',
  red = '#C64F67';
const deviceName = (d: Device) => d.name?.trim() || tr('connectedDevices.appleWatchDefault');
const deviceStatus = (d: Device) =>
  d.last_seen_at
    ? tr('connectedDevices.linkedLastActive', {
        date: new Date(d.last_seen_at).toLocaleDateString(),
      })
    : tr('connectedDevices.linkedDate', { date: new Date(d.linked_at).toLocaleDateString() });
export default function ConnectedDevices({
  focused = true,
  onOpenThemes,
  onCreateAccount,
}: {
  focused?: boolean;
  onOpenThemes?: () => void;
  onCreateAccount?: () => void;
}) {
  const [devices, setDevices] = useState<Device[]>([]),
    [connecting, setConnecting] = useState(false),
    [loading, setLoading] = useState(false),
    [message, setMessage] = useState('');
  const [code, setCode] = useState(''),
    [waiting, setWaiting] = useState(false),
    [loaded, setLoaded] = useState(false);
  const [, setFamilyReload] = useState(0);
  const [adding, setAdding] = useState<'mine' | 'family' | null>(null),
    [step, setStep] = useState<'link' | 'color'>('link'),
    [pending, setPending] = useState<Pending | null>(null);
  const [color, setColor] = useState<WatchColor | null>(null),
    [details, setDetails] = useState<Device | null>(null),
    [recoloring, setRecoloring] = useState(false);
  const waitColor = useRef<WatchColor | null>(null);
  const isGuest = useIsGuest();
  const { setup, status: watch, checkAgain } = useWatchSetup(focused);
  const { isPlus, showPaywall } = usePlus();
  async function call(action: string, extra: Record<string, unknown> = {}) {
    const { data, error } = await supabase.functions.invoke('watch-pairing', {
      body: { action, ...extra },
    });
    if (error || data?.error) {
      let msg = data?.error;
      if (!msg && error && 'context' in error) {
        try {
          msg = (await (error as any).context.json())?.error;
        } catch {}
      }
      throw Error(msg || error?.message || tr('connectedDevices.connectionFailed'));
    }
    return data;
  }
  async function load() {
    setLoading(true);
    try {
      setDevices((await call('list')).devices || []);
      setLoaded(true);
    } catch (e: any) {
      setMessage(e.message);
    } finally {
      setLoading(false);
    }
  }
  // Refresh linked watches whenever the Watches tab is shown again or the app returns to the foreground.
  useEffect(() => {
    if (!focused || isGuest) return;
    void load();
    setFamilyReload((n) => n + 1);
  }, [focused, isGuest]);
  useEffect(() => {
    if (isGuest) return;
    const app = AppState.addEventListener('change', (st) => {
      if (st === 'active' && focused) void load();
    });
    return () => app.remove();
  }, [focused, isGuest]);
  function closeAdd() {
    setAdding(null);
    setStep('link');
    setPending(null);
    setColor(null);
    setCode('');
    setWaiting(false);
  }
  async function approve(action: 'approve' | 'approve_code', details: Record<string, unknown>) {
    if (isGuest) {
      setMessage(tr('connectedDevices.createAccountToLink'));
      return;
    }
    setConnecting(true);
    setMessage('');
    try {
      const approved = await call(action, details);
      closeAdd();
      if (approved?.family) {
        setFamilyReload((n) => n + 1);
        familyProfilesChanged();
        setMessage(tr('connectedDevices.familyWatchAdded'));
      } else
        setMessage(
          tr('connectedDevices.deviceLinkedMessage', {
            name: approved?.deviceName || tr('connectedDevices.appleWatchDefault'),
          })
        );
      await load();
    } catch (e: any) {
      // Auto-link and Link can send the same watch request; the second approve loses after the first already linked it.
      if (action === 'approve' && /already used/.test(e.message || '')) {
        closeAdd();
        await load();
        return;
      }
      // Back to the code step; the chosen color is kept for the retry.
      setStep('link');
      setMessage(e.message || tr('connectedDevices.connectionFailed'));
      if (!isPlus && /Family watch limit/.test(e.message || '')) {
        setMessage(tr('connectedDevices.familyLimitPaywall'));
        showPaywall('family');
      }
    } finally {
      setConnecting(false);
    }
  }
  // One-tap link for this iPhone's own watch: approve its pending request, or ask the watch to start one.
  function linkThisWatch(c: WatchColor) {
    setMessage('');
    const p = getPendingWatchPairing();
    if (p) {
      void approve('approve', { ...p, color: c });
      return;
    }
    if (!requestWatchPairing()) {
      setStep('link');
      setMessage(tr('connectedDevices.openWatchAndLinkAgain'));
      return;
    }
    waitColor.current = c;
    setWaiting(true);
  }
  useEffect(() => {
    if (!waiting) return;
    // The automatic link (no color chosen) also arrives here; it saves no color and the owner can pick one later.
    const sub = onWatchPairingRequest((p) => {
      setWaiting(false);
      void approve('approve', waitColor.current ? { ...p, color: waitColor.current } : p);
    });
    const t = setTimeout(() => {
      setWaiting(false);
      setStep('link');
      setMessage(tr('connectedDevices.openWatchAndLinkAgain'));
    }, 20000);
    return () => {
      sub.remove();
      clearTimeout(t);
    };
  }, [waiting]);
  function finish() {
    if (!color || !pending) return;
    if (pending.action === 'self') linkThisWatch(color);
    else void approve('approve_code', { code: pending.code, color, family: adding === 'family' });
  }
  const digits = code.replace(/\D/g, '');
  const watches = devices.filter((d) => d.platform === 'watchos');
  const ownWatchLinked = watches.length > 0;
  async function saveColor(d: Device, c: WatchColor) {
    await call('set_color', { deviceId: d.id, color: c });
    setDevices((list) => list.map((x) => (x.id === d.id ? { ...x, watch_color: c } : x)));
    setDetails((x) => (x && x.id === d.id ? { ...x, watch_color: c } : x));
  }
  async function remove(device: Device) {
    Alert.alert(
      tr('connectedDevices.removeDeviceTitle'),
      tr('connectedDevices.removeDeviceMessage', { name: deviceName(device) }),
      [
        { text: tr('common.cancel'), style: 'cancel' },
        {
          text: tr('connectedDevices.removeDeviceButton'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setLoading(true);
              try {
                await call('remove', { deviceId: device.id });
                setDetails(null);
                setDevices((current) => current.filter((d) => d.id !== device.id));
                await load();
              } catch (e: any) {
                Alert.alert(tr('connectedDevices.removalFailed'), e.message);
              } finally {
                setLoading(false);
              }
            })();
          },
        },
      ]
    );
  }
  const previewName =
    adding === 'family'
      ? tr('connectedDevices.familyWatch')
      : shortProfileName(watches[0]?.name || tr('connectedDevices.appleWatchDefault'));
  return (
    <View style={{ gap: 13 }}>
      <Text style={[styles.title, { fontSize: 22 }]} accessibilityRole="header">
        {tr('connectedDevices.watchesTitle')}
      </Text>
      <WatchSetupCard
        setup={setup}
        linked={isGuest ? null : loaded ? ownWatchLinked : null}
        onCheckAgain={checkAgain}
        onLink={
          isGuest
            ? undefined
            : () => {
                setMessage('');
                setAdding('mine');
                setPending({ action: 'self' });
                setStep('color');
              }
        }
      />
      {isGuest ? (
        <View style={[styles.card, { paddingVertical: 14 }]}>
          <Text style={{ fontWeight: '800', color: '#271C49' }}>
            {tr('connectedDevices.linkWatchToAccountTitle')}
          </Text>
          <Text style={styles.sub}>{tr('connectedDevices.linkWatchToAccountDesc')}</Text>
          {onCreateAccount ? (
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.button}
              onPress={onCreateAccount}
            >
              <Text style={styles.buttonText}>{tr('connectedDevices.createFreeAccount')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      {message && !adding ? (
        <Text style={[styles.sub, { fontWeight: '700' }]}>{message}</Text>
      ) : null}
      {!isGuest ? (
        <>
          <SectionHeader
            title={tr('connectedDevices.myWatches')}
            action={tr('connectedDevices.addWatch')}
            disabled={isGuest}
            onAction={() => {
              setMessage('');
              setAdding('mine');
            }}
          />
          <View style={{ gap: 10 }}>
            {loading && !devices.length ? <ActivityIndicator color={purple} /> : null}
            {!loading && !watches.length ? (
              <Text style={[styles.sub, { paddingVertical: 8 }]}>
                {tr('connectedDevices.noWatchLinked')}
              </Text>
            ) : null}
            {watches.map((d, i) => (
              <WatchRow
                key={d.id}
                last={i === watches.length - 1}
                color={isWatchColor(d.watch_color) ? d.watch_color : null}
                name={shortProfileName(deviceName(d))}
                title={deviceName(d)}
                label={tr('connectedDevices.deviceDetailsLabel', { name: deviceName(d) })}
                lines={[
                  deviceStatus(d),
                  isWatchColor(d.watch_color) ? '' : tr('connectedDevices.chooseColorInDetails'),
                ]}
                onPress={() => setDetails(d)}
              />
            ))}
          </View>
          {onOpenThemes ? (
            <SettingsItem
              title={tr('connectedDevices.watchTheme')}
              subtitle={tr('connectedDevices.chooseWatchColorSub')}
              status={tr('connectedDevices.syncsAutomatically')}
              icon="watch-outline"
              accent={purple}
              onPress={onOpenThemes}
            />
          ) : null}
        </>
      ) : null}

      <Modal
        visible={!!adding}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={connecting ? undefined : closeAdd}
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets
          style={{ backgroundColor: '#F4FAF6' }}
          contentContainerStyle={{ padding: 22, gap: 14 }}
          keyboardShouldPersistTaps="handled"
        >
          <TouchableOpacity
            disabled={connecting}
            accessibilityRole="button"
            onPress={() => (step === 'color' ? setStep('link') : closeAdd())}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44 }}
          >
            <Ionicons name="chevron-back" size={22} color="#1D2B33" />
            <Text style={{ color: '#1D2B33', fontWeight: '800', fontSize: 16 }}>
              {step === 'color' ? tr('common.back') : tr('common.cancel')}
            </Text>
          </TouchableOpacity>
          <View style={WATCH_HERO}>
            <WatchImage color={color} name={previewName} width={104} />
            <Text accessibilityRole="header" style={[styles.title, { fontSize: 24 }]}>
              {adding === 'family'
                ? tr('connectedDevices.addFamilyWatch')
                : tr('connectedDevices.addWatch')}
            </Text>
            <Text
              style={{ fontSize: 13, fontWeight: '700', color: '#3B6B58', textAlign: 'center' }}
            >
              {step === 'link'
                ? tr('connectedDevices.openWatchForCode')
                : tr('connectedDevices.pickWatchColorHint')}
            </Text>
          </View>
          {step === 'link' ? (
            <>
              {adding === 'mine' && watch.paired && watch.installed ? (
                <View style={[WATCH_CARD, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
                  <View
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 23,
                      backgroundColor: '#F1EDFB',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="watch" size={24} color={purple} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '900', color: '#271C49', fontSize: 15 }}>
                      {tr('connectedDevices.thisIphonesWatch')}
                    </Text>
                    <Text style={styles.sub}>
                      {ownWatchLinked
                        ? tr('connectedDevices.linkedToThisAccount')
                        : tr('connectedDevices.moodpalsInstalled')}
                    </Text>
                  </View>
                  {ownWatchLinked ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        backgroundColor: '#E4F6EA',
                        borderRadius: 12,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                      }}
                    >
                      <Ionicons name="checkmark-circle" size={15} color="#23966A" />
                      <Text style={{ fontWeight: '900', color: '#23966A', fontSize: 13 }}>
                        {tr('connectedDevices.linked')}
                      </Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={tr('connectedDevices.linkThisWatchAccessibility')}
                      onPress={() => {
                        setMessage('');
                        setPending({ action: 'self' });
                        setStep('color');
                      }}
                      style={[
                        styles.small,
                        {
                          borderRadius: 16,
                          shadowColor: '#4B39A0',
                          shadowOpacity: 1,
                          shadowRadius: 0,
                          shadowOffset: { width: 0, height: 4 },
                        },
                      ]}
                    >
                      <Text style={styles.buttonText}>{tr('connectedDevices.linkAction')}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : null}
              <View style={[WATCH_CARD, { gap: 12 }]}>
                <Text style={{ fontWeight: '900', color: '#271C49', fontSize: 16 }}>
                  {tr('connectedDevices.enterWatchCode')}
                </Text>
                <Text style={styles.sub}>
                  {adding === 'family'
                    ? tr('connectedDevices.typeFamilyWatchCode')
                    : tr('connectedDevices.typeWatchCode')}
                </Text>
                <View style={{ height: 60 }}>
                  <View pointerEvents="none" style={{ flexDirection: 'row', gap: 6, height: 60 }}>
                    {[0, 1, 2, 3, 4, 5].map((i) => {
                      const ch = code[i],
                        cur = i === Math.min(code.length, 5);
                      return (
                        <View
                          key={i}
                          style={{
                            flex: 1,
                            borderRadius: 14,
                            borderWidth: 2,
                            borderColor: ch ? purple : cur ? '#B9A7F0' : '#E3DCF2',
                            backgroundColor: ch ? '#F1EDFB' : '#fff',
                            alignItems: 'center',
                            justifyContent: 'center',
                            shadowColor: ch ? '#C9B4F5' : '#EEEAF4',
                            shadowOpacity: 1,
                            shadowRadius: 0,
                            shadowOffset: { width: 0, height: 3 },
                          }}
                        >
                          <Text style={{ fontSize: 26, fontWeight: '900', color: '#271C49' }}>
                            {ch || ''}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                  <TextInput
                    value={code}
                    onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    maxLength={6}
                    accessibilityLabel={tr('connectedDevices.watchCodeLabel')}
                    caretHidden
                    style={[
                      StyleSheet.absoluteFill,
                      { color: 'transparent', opacity: 0.02, fontSize: 1 },
                    ]}
                    onSubmitEditing={() => {
                      if (digits.length === 6) {
                        setPending({ action: 'approve_code', code: digits });
                        setStep('color');
                      }
                    }}
                  />
                </View>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={digits.length !== 6}
                  onPress={() => {
                    setMessage('');
                    setPending({ action: 'approve_code', code: digits });
                    setStep('color');
                  }}
                  style={[
                    styles.button,
                    {
                      minHeight: 56,
                      borderRadius: 18,
                      justifyContent: 'center',
                      shadowColor: '#4B39A0',
                      shadowOpacity: 1,
                      shadowRadius: 0,
                      shadowOffset: { width: 0, height: 5 },
                    },
                    digits.length !== 6 && { opacity: 0.45 },
                  ]}
                >
                  <Text style={[styles.buttonText, { fontSize: 17 }]}>
                    {tr('connectedDevices.next')}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <>
              <Text style={{ fontWeight: '800', color: '#271C49' }}>
                {tr('connectedDevices.chooseWatchColor')}
              </Text>
              <Text style={styles.sub}>{COLOR_NOTE()}</Text>
              <WatchColorGrid value={color} onChange={setColor} name={previewName} />
              {connecting || waiting ? (
                <View style={{ alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator color={purple} />
                  <Text style={styles.sub}>
                    {waiting
                      ? tr('connectedDevices.waitingForWatch')
                      : tr('connectedDevices.securelyLinking')}
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={!color}
                  onPress={finish}
                  style={[
                    styles.button,
                    {
                      minHeight: 56,
                      borderRadius: 18,
                      justifyContent: 'center',
                      shadowColor: '#4B39A0',
                      shadowOpacity: 1,
                      shadowRadius: 0,
                      shadowOffset: { width: 0, height: 5 },
                    },
                    !color && { opacity: 0.45 },
                  ]}
                >
                  <Text style={styles.buttonText}>
                    {color
                      ? tr('connectedDevices.finish')
                      : tr('connectedDevices.chooseColorToFinish')}
                  </Text>
                </TouchableOpacity>
              )}
            </>
          )}
          {message ? (
            <Text style={[styles.sub, { color: red, fontWeight: '700' }]}>{message}</Text>
          ) : null}
        </ScrollView>
      </Modal>

      <Modal
        visible={!!details}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setDetails(null)}
      >
        {details ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            style={{ backgroundColor: '#F4FAF6' }}
            contentContainerStyle={{ padding: 20, gap: 12 }}
          >
            <TouchableOpacity
              onPress={() => setDetails(null)}
              accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
            >
              <Ionicons name="chevron-back" size={22} color="#1D2B33" />
              <Text style={{ color: '#1D2B33', fontWeight: '800', fontSize: 16 }}>
                {tr('connectedDevices.watchesTitle')}
              </Text>
            </TouchableOpacity>
            <View style={WATCH_HERO}>
              <WatchImage
                color={isWatchColor(details.watch_color) ? details.watch_color : null}
                name={shortProfileName(deviceName(details))}
                width={130}
              />
              <Text style={styles.title}>{deviceName(details)}</Text>
            </View>
            <View style={WATCH_CARD}>
              <Text style={{ color: '#6E7D86', fontSize: 13 }}>
                {tr('connectedDevices.profileLabel')}{' '}
                <Text style={{ color: '#1D2B33', fontWeight: '700' }}>
                  {tr('connectedDevices.yourAccount')}
                </Text>
              </Text>
              <Text style={{ color: '#6E7D86', fontSize: 13 }}>
                {tr('connectedDevices.statusLabel')}{' '}
                <Text style={{ color: '#1D2B33', fontWeight: '700' }}>{deviceStatus(details)}</Text>
              </Text>
            </View>
            <WatchShareGroup kind="watch" id={details.id} />
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => setRecoloring(true)}
              style={WATCH_ROW}
            >
              <Ionicons
                name="color-palette-outline"
                size={20}
                color="#34B37E"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: '#E4F6EA',
                  textAlign: 'center',
                  lineHeight: 36,
                  overflow: 'hidden',
                }}
              />
              <Text style={{ flex: 1, fontWeight: '800', color: '#1D2B33' }}>
                {tr('connectedDevices.watchColor')}
              </Text>
              <Text style={{ color: '#6E7D86' }}>
                {isWatchColor(details.watch_color)
                  ? colorName(details.watch_color)
                  : tr('connectedDevices.choose')}
              </Text>
              <Ionicons name="chevron-forward" size={17} color="#6E7D86" />
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => void remove(details)}
              style={WATCH_DANGER}
            >
              <Ionicons name="trash-outline" size={18} color={red} />
              <Text style={{ color: red, fontWeight: '900', fontSize: 15 }}>
                {tr('connectedDevices.removeWatch')}
              </Text>
            </TouchableOpacity>
            <WatchColorSheet
              visible={recoloring}
              name={shortProfileName(deviceName(details))}
              initial={isWatchColor(details.watch_color) ? details.watch_color : null}
              onSave={(c) => saveColor(details, c)}
              onClose={() => setRecoloring(false)}
            />
          </ScrollView>
        ) : null}
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  title: { fontWeight: '900', fontSize: 20, color: '#251C45' },
  sub: { fontSize: 12, lineHeight: 19, color: '#807694' },
  button: { backgroundColor: purple, borderRadius: 14, padding: 14, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: '900' },
  card: {
    backgroundColor: 'white',
    borderRadius: 18,
    paddingHorizontal: 15,
    paddingVertical: 6,
    gap: 10,
    ...CARD_EDGE,
  },
  small: {
    backgroundColor: purple,
    borderRadius: 12,
    paddingHorizontal: 20,
    minHeight: 44,
    minWidth: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  code: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCD5EA',
    paddingHorizontal: 14,
    fontSize: 24,
    letterSpacing: 6,
    fontWeight: '800',
    color: '#271C49',
    fontVariant: ['tabular-nums'],
  },
});
