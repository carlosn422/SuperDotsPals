import { IconTile } from './IconTile';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import SwipeSheet from './SwipeSheet';
import Svg, { Circle } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from './supabase';
import { APP_THEME as T, CARD_EDGE } from './MoodMascot';
import {
  authenticateGuardian,
  getBreakState,
  onBreakState,
  sendBreakCommand,
  type BreakState,
} from './modules/watch-link/screenBreak';
import { useReduceMotion } from './CircleComponents';
import { DeviceArt, DeviceHero, LockButton } from './ScreenBreakPath';
import { t as tr } from './i18n';

/** Family devices (iPads / spare iPhones) belong to the parent's family account, never to a child.
 *  The child is chosen per session; the parent's own iPhone is the device id PHONE. */
export const PHONE = 'phone';
export type FamilyDevice = {
  id: string;
  name: string;
  device_type: 'ipad' | 'iphone';
  status: 'active' | 'unlinking' | 'removed';
  auth_status: 'unknown' | 'approved' | 'denied';
  auth_kind: 'child' | 'individual' | null;
  selection_count: number;
  restricted: boolean;
  last_sync_at: string | null;
  recovery_code: string;
  created_at: string;
};
export type DeviceCommand = {
  id: string;
  device_id: string;
  type: string;
  status: 'pending' | 'delivered' | 'acknowledged' | 'rejected' | 'expired' | 'canceled';
  error: string | null;
  error_code: string | null;
  session_id: string | null;
  child_id: string | null;
  minutes: number | null;
  created_at: string;
  updated_at?: string;
};
export type RemoteSession = {
  id: string;
  child_id: string;
  family_device_id: string;
  started_at: string;
  deadline_at: string;
  granted_seconds: number;
  status: string;
  version: number;
};
type DevicesData = {
  devices: FamilyDevice[];
  defaultId: string;
  commands: DeviceCommand[];
  sessions: RemoteSession[];
  loaded: boolean;
  offline: string[];
};

// A device should answer within 20s. Past that the command is canceled and the device shows "Device offline" briefly.
const ANSWER_MS = 20000,
  OFFLINE_MS = 5000;
const firstSeen = new Map<string, number>(),
  timedOut = new Set<string>(),
  offlineUntil = new Map<string, number>();
function dropUnanswered(list: DeviceCommand[], now: number) {
  let next = Infinity;
  const commands = list.filter((x) => {
    if (x.status !== 'pending' && x.status !== 'delivered') return true;
    if (timedOut.has(x.id)) return false;
    if (!firstSeen.has(x.id))
      firstSeen.set(x.id, now - Date.parse(x.created_at) > 60000 ? now - ANSWER_MS : now);
    const due = firstSeen.get(x.id)! + ANSWER_MS;
    if (now < due) {
      next = Math.min(next, due);
      return true;
    }
    timedOut.add(x.id);
    offlineUntil.set(x.device_id, now + OFFLINE_MS);
    void supabase.rpc('family_device_cancel_command', { p_command: x.id });
    return false;
  });
  const offline = [...offlineUntil]
    .filter(([, u]) => u > now)
    .map(([id, u]) => {
      next = Math.min(next, u);
      return id;
    });
  return { commands, offline, next };
}

const listeners = new Set<() => void>();
export function familyDevicesChanged() {
  listeners.forEach((l) => l());
}

export function useFamilyDevices(enabled = true) {
  const [data, setData] = useState<DevicesData>({
    devices: [],
    defaultId: PHONE,
    commands: [],
    sessions: [],
    loaded: false,
    offline: [],
  });
  const wake = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const load = useCallback(async () => {
    const since = new Date(Date.now() - 10 * 60000).toISOString();
    const [d, p, c, s] = await Promise.all([
      supabase
        .from('family_devices')
        .select(
          'id,name,device_type,status,auth_status,auth_kind,selection_count,restricted,last_sync_at,recovery_code,created_at'
        )
        .neq('status', 'removed')
        .order('created_at'),
      supabase.from('family_device_prefs').select('default_device_id').maybeSingle(),
      supabase
        .from('family_device_commands')
        .select('*')
        .gte('created_at', since)
        .order('seq', { ascending: false })
        .limit(100),
      supabase
        .from('screen_break_sessions')
        .select(
          'id,child_id,family_device_id,started_at,deadline_at,granted_seconds,status,version'
        )
        .not('family_device_id', 'is', null)
        .eq('status', 'active')
        .gt('deadline_at', new Date().toISOString()),
    ]);
    if (d.error) return;
    const devices = (d.data as FamilyDevice[]) || [];
    const def =
      p.data?.default_device_id && devices.some((x) => x.id === p.data!.default_device_id)
        ? p.data.default_device_id
        : PHONE;
    const now = Date.now(),
      { commands, offline, next } = dropUnanswered((c.data as DeviceCommand[]) || [], now);
    clearTimeout(wake.current);
    if (next < Infinity) wake.current = setTimeout(() => void load(), next - now + 100);
    setData({
      devices,
      defaultId: def,
      commands,
      sessions: (s.data as RemoteSession[]) || [],
      loaded: true,
      offline,
    });
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void load();
    listeners.add(load);
    const ch = supabase
      .channel('family-devices-' + Math.random().toString(36).slice(2))
      .on(
        'postgres_changes' as any,
        { event: '*', schema: 'public', table: 'family_devices' },
        () => void load()
      )
      .on(
        'postgres_changes' as any,
        { event: '*', schema: 'public', table: 'family_device_commands' },
        () => void load()
      )
      .on(
        'postgres_changes' as any,
        { event: '*', schema: 'public', table: 'screen_break_sessions' },
        () => void load()
      )
      .subscribe();
    const t = setInterval(() => {
      if (AppState.currentState === 'active') void load();
    }, 20000);
    return () => {
      listeners.delete(load);
      clearInterval(t);
      clearTimeout(wake.current);
      void supabase.removeChannel(ch);
    };
  }, [enabled, load]);
  return { ...data, reload: load };
}

async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw Error(error.message || tr('familyDevices.requestFailed'));
  familyDevicesChanged();
  return data;
}
export const deviceCommand = (
  device: string,
  type: string,
  opts: { minutes?: number; child?: string; replace?: boolean } = {}
) =>
  rpc('family_device_command', {
    p_device: device,
    p_type: type,
    p_minutes: opts.minutes ?? null,
    p_child: opts.child ?? null,
    ...(opts.replace ? { p_replace: true } : {}),
  });
export const cancelDeviceCommand = (command: string) =>
  rpc('family_device_cancel_command', { p_command: command });

export function lastSeen(d: FamilyDevice, now = Date.now()) {
  if (!d.last_sync_at) return tr('familyDevices.notConnectedYet');
  const m = Math.round((now - Date.parse(d.last_sync_at)) / 60000);
  return m < 1
    ? tr('familyDevices.seenJustNow')
    : m < 60
      ? tr('familyDevices.seenMinAgo', { count: m })
      : m < 1440
        ? tr('familyDevices.seenHoursAgo', { count: Math.round(m / 60) })
        : tr('familyDevices.seenDaysAgo', { count: Math.round(m / 1440) });
}

/** The parent-visible state of one family device. A session only shows as active after the device acknowledged it. */
export function deviceStatus(
  d: FamilyDevice,
  commands: DeviceCommand[],
  sessions: RemoteSession[],
  now = Date.now()
): { label: string; tone: 'ok' | 'busy' | 'warn'; pending?: DeviceCommand } {
  const pending = commands.find(
    (c) => c.device_id === d.id && (c.status === 'pending' || c.status === 'delivered')
  );
  const stale = !d.last_sync_at || now - Date.parse(d.last_sync_at) > 10 * 60000;
  if (d.status === 'unlinking')
    return { label: tr('familyDevices.unlinkPending'), tone: 'warn', pending };
  if (pending) {
    if (stale && now - Date.parse(pending.created_at) > 20000)
      return { label: tr('familyDevices.waitingForConnection'), tone: 'warn', pending };
    const label =
      pending.type === 'START_SESSION'
        ? pending.status === 'pending'
          ? tr('familyDevices.connecting')
          : tr('familyDevices.startingTimer')
        : pending.type === 'EXTEND_SESSION'
          ? tr('familyDevices.updatingTimer')
          : pending.type === 'END_SESSION' || pending.type === 'LOCK_APPS'
            ? tr('familyDevices.lockPending')
            : pending.type === 'UNLOCK_APPS'
              ? tr('familyDevices.updating')
              : tr('familyDevices.connecting');
    return { label, tone: 'busy', pending };
  }
  if (d.auth_status !== 'approved')
    return { label: tr('familyDevices.authRequired'), tone: 'warn' };
  if (sessions.some((s) => s.family_device_id === d.id && Date.parse(s.deadline_at) > now))
    return { label: tr('familyDevices.timerActive'), tone: 'busy' };
  if (stale && d.last_sync_at && now - Date.parse(d.last_sync_at) > 60 * 60000)
    return { label: tr('familyDevices.deviceUnavailable'), tone: 'warn' };
  if (d.restricted) return { label: tr('familyDevices.appsLocked'), tone: 'ok' };
  return { label: tr('familyDevices.ready'), tone: 'ok' };
}

export type DeviceOption = {
  id: string;
  name: string;
  tablet?: boolean;
  busy?: string;
  note?: string;
};
const WARN = '#B7791F';
/** The device for this timer as one row; tapping it slides up every device with who's using it. */
export function DeviceSelect({
  options,
  selected,
  defaultId,
  onSelect,
}: {
  options: DeviceOption[];
  selected: string;
  defaultId: string;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (options.length < 2) return null;
  const cur = options.find((o) => o.id === selected) || options[0];
  const icon = (o: DeviceOption) => (
    <View style={s.optIcon}>
      <Ionicons
        name={o.tablet ? 'tablet-portrait-outline' : 'phone-portrait-outline'}
        size={20}
        color={T.primary}
      />
    </View>
  );
  const status = (o: DeviceOption) => (
    <Text style={[s.optSub, !!o.busy && { color: WARN, fontWeight: '700' }]} numberOfLines={1}>
      {o.busy || o.note || tr('familyDevices.available')}
    </Text>
  );
  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={
          cur.busy
            ? tr('familyDevices.deviceSelectA11yBusy', { name: cur.name, busy: cur.busy })
            : tr('familyDevices.deviceSelectA11y', { name: cur.name })
        }
        onPress={() => setOpen(true)}
        style={s.select}
      >
        {icon(cur)}
        <View style={{ flex: 1 }}>
          <Text style={s.optName} numberOfLines={1}>
            {cur.name}
          </Text>
          {status(cur)}
        </View>
        <Text style={s.selectLink}>{tr('familyDevices.change')}</Text>
        <Ionicons name="chevron-down" size={18} color={T.primary} />
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View
          style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29,43,51,0.3)' }}
        >
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
            accessibilityLabel={tr('common.close')}
          />
          <SwipeSheet onClose={() => setOpen(false)} style={{ maxHeight: '85%' }}>
            <View
              style={s.sheet}
              accessibilityRole="radiogroup"
              accessibilityLabel={tr('familyDevices.device')}
            >
              <View style={s.grabber} />
              <Text style={s.sheetTitle}>{tr('familyDevices.chooseDevice')}</Text>
              <ScrollView
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets
                style={{ flexGrow: 0 }}
                contentContainerStyle={{ gap: 10 }}
              >
                {options.map((o) => {
                  const on = o.id === selected;
                  return (
                    <TouchableOpacity
                      key={o.id}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      onPress={() => {
                        onSelect(o.id);
                        setOpen(false);
                      }}
                      style={[s.opt, on && s.optOn]}
                    >
                      {icon(o)}
                      <View style={{ flex: 1 }}>
                        <Text style={s.optName} numberOfLines={1}>
                          {o.name}
                          {o.id === defaultId ? tr('familyDevices.defaultSuffix') : ''}
                        </Text>
                        {status(o)}
                      </View>
                      {on ? <Ionicons name="checkmark-circle" size={24} color={T.primary} /> : null}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </SwipeSheet>
        </View>
      </Modal>
    </>
  );
}

/** Default device first, then the other family devices, then This iPhone. */
export function deviceOrder(devices: FamilyDevice[], defaultId: string): string[] {
  const ids = devices.map((d) => d.id);
  return defaultId === PHONE
    ? [PHONE, ...ids]
    : [...ids.filter((id) => id === defaultId), ...ids.filter((id) => id !== defaultId), PHONE];
}

export const THIS_PHONE = () =>
  ({
    id: PHONE,
    name: tr('familyDevices.thisIphone'),
    device_type: 'iphone',
  }) as unknown as FamilyDevice;

/** Scrolls a name that's too long for its card back and forth. */
function Marquee({ text, style, width = 60 }: { text: string; style: any; width?: number }) {
  const reduce = useReduceMotion(),
    [tw, setTw] = useState(0),
    x = useRef(new Animated.Value(0)).current,
    over = Math.ceil(tw - width);
  useEffect(() => {
    x.setValue(0);
    if (over <= 0 || reduce) return;
    const a = Animated.loop(
      Animated.sequence([
        Animated.delay(1200),
        Animated.timing(x, { toValue: -over, duration: over * 45, useNativeDriver: true }),
        Animated.delay(1000),
        Animated.timing(x, { toValue: 0, duration: over * 45, useNativeDriver: true }),
      ])
    );
    a.start();
    return () => a.stop();
  }, [over, reduce]);
  return (
    <View style={{ width, overflow: 'hidden' }} accessible accessibilityLabel={text}>
      <Animated.View
        style={{
          width: 400,
          flexDirection: 'row',
          transform: [{ translateX: over > 0 ? x : Math.max(0, (width - tw) / 2) }],
        }}
      >
        <Text
          style={[style, { flexShrink: 0 }]}
          onLayout={(e) => setTw(e.nativeEvent.layout.width)}
        >
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}

/** The selected device's card; its settings slide up. Devices are picked from DeviceDock. */
export function FamilyDevicesScreen({
  childName,
  onStart,
  selectedId,
  adding,
  onAddDone,
}: {
  childName: (id: string) => string;
  onStart?: (device: FamilyDevice) => void;
  selectedId?: string | null;
  adding?: boolean;
  onAddDone?: () => void;
}) {
  const { devices, defaultId, commands, sessions, loaded } = useFamilyDevices();
  const [sheet, setSheet] = useState<string | null>(null),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  const open = devices.find((d) => d.id === sheet);
  useEffect(() => {
    if (sheet && loaded && !open) setSheet(null);
  }, [sheet, loaded, open]);
  const id =
    selectedId && (selectedId === PHONE || devices.some((d) => d.id === selectedId))
      ? selectedId
      : deviceOrder(devices, defaultId)[0];
  const d = devices.find((x) => x.id === id);
  const [phoneState, setPhoneState] = useState<BreakState | null>(() => getBreakState());
  useEffect(() => {
    const sub = onBreakState(setPhoneState);
    return () => sub.remove();
  }, []);
  const phoneSend = (a: 'lock' | 'unlock') => {
    const r = sendBreakCommand(a);
    if (r.state) setPhoneState(r.state);
    if (!r.ok)
      Alert.alert(
        tr('familyDevices.thisIphone'),
        r.error || tr('familyDevices.somethingWentWrong')
      );
  };
  return (
    <View style={{ gap: 14 }}>
      {adding ? <AddDevice onDone={() => onAddDone?.()} /> : null}
      {!loaded ? <ActivityIndicator color={T.primary} /> : null}
      {!adding ? (
        d ? (
          <DeviceCard
            device={d}
            isDefault={defaultId === d.id}
            commands={commands}
            sessions={sessions}
            now={now}
            childName={childName}
            onOpen={() => setSheet(d.id)}
            onStart={onStart}
          />
        ) : (
          <>
            <DeviceHero
              name={tr('familyDevices.thisIphone')}
              a11y={
                defaultId === PHONE
                  ? tr('familyDevices.thisIphoneDefaultA11y')
                  : tr('familyDevices.thisIphone')
              }
              pill={
                defaultId === PHONE ? (
                  <DefaultPill />
                ) : (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={tr('familyDevices.makeThisIphoneDefault')}
                    onPress={() =>
                      void rpc('family_device_clear_default', {}).catch((e) =>
                        Alert.alert(tr('familyDevices.familyDevicesTitle'), e.message)
                      )
                    }
                    style={s.textBtn}
                  >
                    <Text style={s.link}>{tr('familyDevices.makeDefault')}</Text>
                  </TouchableOpacity>
                )
              }
              tone={
                phoneState?.manualLock
                  ? 'locked'
                  : phoneState?.session?.status === 'active'
                    ? 'running'
                    : 'ok'
              }
              progress={
                phoneState?.session?.status === 'active'
                  ? Math.max(
                      0,
                      (phoneState.session.deadline * 1000 - now) /
                        (phoneState.session.grantedSeconds * 1000)
                    )
                  : undefined
              }
              initial={
                phoneState?.session?.status === 'active'
                  ? childName(phoneState.session.childId).slice(0, 1).toUpperCase()
                  : undefined
              }
              status={
                phoneState?.manualLock
                  ? { icon: 'lock-closed', color: '#7A4FE0', text: tr('familyDevices.appsLocked') }
                  : phoneState?.session?.status === 'active'
                    ? {
                        icon: 'timer',
                        color: T.primary,
                        text: tr('familyDevices.childBreakMinLeft', {
                          name: childName(phoneState.session.childId),
                          count: Math.max(
                            1,
                            Math.ceil((phoneState.session.deadline * 1000 - now) / 60000)
                          ),
                        }),
                      }
                    : { icon: 'checkmark-circle', color: OK, text: tr('familyDevices.available') }
              }
              action={
                phoneState?.manualLock ? (
                  <LockButton
                    mode="unlock"
                    note={tr('familyDevices.appsLockedNote')}
                    onPress={() => phoneSend('unlock')}
                  />
                ) : phoneState?.session?.status === 'active' ? (
                  <LockButton
                    mode="disabled"
                    note={tr('familyDevices.lockAppsAfterBreak', {
                      name: childName(phoneState.session.childId),
                    })}
                  />
                ) : (
                  <LockButton
                    mode="lock"
                    note={tr('familyDevices.lockAppsNote')}
                    onPress={() => phoneSend('lock')}
                  />
                )
              }
            />
          </>
        )
      ) : null}
      {loaded && !devices.length && !adding ? (
        <Text style={s.sub}>{tr('familyDevices.emptyPrompt')}</Text>
      ) : null}
      <Modal
        visible={!!open}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSheet(null)}
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets
          style={{ flex: 1, backgroundColor: T.background }}
          contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 14 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={s.grabber} />
          {open ? (
            <DeviceSettings
              device={open}
              isDefault={defaultId === open.id}
              now={now}
              onBack={() => setSheet(null)}
              onClose={() => setSheet(null)}
            />
          ) : null}
        </ScrollView>
      </Modal>
    </View>
  );
}

/** Device cards pinned above the tab bar, like the member cards; a running timer shows as a ring of the time left. */
export function DeviceDock({
  devices,
  defaultId,
  sessions,
  selected,
  adding,
  onSelect,
  onAdd,
}: {
  devices: FamilyDevice[];
  defaultId: string;
  sessions: RemoteSession[];
  selected?: string | null;
  adding: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
}) {
  const order = deviceOrder(devices, defaultId),
    cur = selected && order.includes(selected) ? selected : order[0],
    now = Date.now();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!sessions.length) return;
    const t = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, [sessions.length]);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginTop: 4 }}
      contentContainerStyle={{ gap: 10, paddingVertical: 4, paddingHorizontal: 2 }}
    >
      {order.map((id) => {
        const d = devices.find((x) => x.id === id),
          on = !adding && id === cur,
          name = d ? d.name : tr('familyDevices.thisIphone');
        const run = d
          ? sessions.find((x) => x.family_device_id === d.id && Date.parse(x.deadline_at) > now)
          : undefined;
        const frac = run
          ? Math.min(
              1,
              (Date.parse(run.deadline_at) - now) / 1000 / Math.max(1, run.granted_seconds)
            )
          : null;
        const color =
            frac === null
              ? T.primary
              : frac <= 0.2
                ? '#E5484D'
                : frac <= 0.5
                  ? '#F2A93B'
                  : T.primary,
          r = 21,
          cc = 2 * Math.PI * r;
        return (
          <TouchableOpacity
            key={id}
            accessibilityRole="button"
            accessibilityLabel={
              name +
              (frac !== null ? tr('familyDevices.timerRunningSuffix') : '') +
              (defaultId === id ? tr('familyDevices.defaultCommaSuffix') : '')
            }
            accessibilityState={{ selected: on }}
            onPress={() => onSelect(id)}
            style={[s.dockCard, on && { backgroundColor: T.primary, shadowColor: '#1F7E5A' }]}
          >
            <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
              {frac !== null ? (
                <Svg width={48} height={48} style={StyleSheet.absoluteFill}>
                  <Circle
                    cx={24}
                    cy={24}
                    r={r}
                    stroke={on ? 'rgba(255,255,255,.35)' : color + '33'}
                    strokeWidth={3.5}
                    fill="none"
                  />
                  <Circle
                    cx={24}
                    cy={24}
                    r={r}
                    stroke={on ? '#fff' : color}
                    strokeWidth={3.5}
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={cc + ' ' + cc}
                    strokeDashoffset={cc * (1 - frac)}
                    transform="rotate(-90 24 24)"
                  />
                </Svg>
              ) : null}
              <DeviceArt tablet={d?.device_type === 'ipad'} height={frac === null ? 44 : 30} />
            </View>
            <Marquee text={name} width={70} style={[s.dockName, { color: on ? '#fff' : T.ink }]} />
          </TouchableOpacity>
        );
      })}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={
          adding ? tr('familyDevices.closeAddDevice') : tr('familyDevices.addDevice')
        }
        onPress={onAdd}
        style={[
          s.dockCard,
          {
            borderStyle: 'dashed',
            borderWidth: 2,
            backgroundColor: 'transparent',
            shadowOpacity: 0,
            borderColor: adding ? T.primary : '#C9D6CF',
          },
        ]}
      >
        <View
          style={{
            width: 46,
            height: 46,
            borderRadius: 23,
            backgroundColor: '#E4F6EA',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={adding ? 'close' : 'add'} size={26} color={T.primary} />
        </View>
        <Text style={[s.dockName, { color: T.ink }]}>
          {adding ? tr('common.close') : tr('familyDevices.add')}
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const OK = '#2FB574',
  PAUSED = '#C2413A';
const seen = (d: FamilyDevice, now: number) => lastSeen(d, now).replace(/^Seen /, '');
function DefaultPill() {
  return (
    <View style={s.pill}>
      <Text style={s.pillText}>{tr('familyDevices.defaultPill')}</Text>
    </View>
  );
}
function ActionBtn({
  label,
  icon,
  primary,
  danger,
  locked,
  onPress,
}: {
  label: string;
  icon: string;
  primary?: boolean;
  danger?: boolean;
  locked?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      onPress={onPress}
      style={[
        s.action,
        primary && { backgroundColor: T.primary },
        locked && { backgroundColor: '#FDECE8' },
      ]}
    >
      <Ionicons
        name={icon as any}
        size={18}
        color={primary ? '#fff' : danger || locked ? PAUSED : T.ink}
      />
      <Text
        style={[
          s.actionText,
          primary && { color: '#fff' },
          (danger || locked) && { color: PAUSED },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

/** One device: what it's doing now, and only the actions that fit its confirmed state. */
export function DeviceCard({
  device: d,
  isDefault,
  commands,
  sessions,
  now,
  childName,
  onOpen,
  width,
}: {
  width?: number;
  device: FamilyDevice;
  isDefault: boolean;
  commands: DeviceCommand[];
  sessions: RemoteSession[];
  now: number;
  childName: (id: string) => string;
  onOpen: () => void;
  onStart?: (device: FamilyDevice) => void;
}) {
  const [sending, setSending] = useState(false),
    [error, setError] = useState('');
  // Lock state shown right after a tap, until the device confirms it or the command fails.
  const [expect, setExpect] = useState<{ locked: boolean; at: number } | null>(null);
  const st0 = deviceStatus(d, commands, sessions, now);
  const lockPending =
    !!st0.pending && (st0.pending.type === 'LOCK_APPS' || st0.pending.type === 'UNLOCK_APPS');
  const st = expect && lockPending ? { ...st0, pending: undefined } : st0;
  const locked = expect?.locked ?? d.restricted;
  useEffect(() => {
    if (expect && !lockPending && (d.restricted === expect.locked || Date.now() - expect.at > 4000))
      setExpect(null);
  }, [expect, lockPending, d.restricted, now]);
  const session = sessions.find(
    (x) => x.family_device_id === d.id && Date.parse(x.deadline_at) > now
  );
  const failed = commands.find(
    (c) =>
      c.device_id === d.id &&
      (c.status === 'rejected' || c.status === 'expired') &&
      now - Date.parse(c.updated_at || c.created_at) < 120000
  );
  const ready = d.status === 'active' && d.auth_status === 'approved' && d.selection_count > 0;
  const toggleLock = () => {
    const target = !locked;
    setExpect({ locked: target, at: Date.now() });
    setError('');
    void deviceCommand(d.id, target ? 'LOCK_APPS' : 'UNLOCK_APPS').catch(() => setExpect(null));
  };
  const left = session
    ? tr('familyDevices.minLeft', {
        count: Math.max(1, Math.ceil((Date.parse(session.deadline_at) - now) / 60000)),
      })
    : '';
  const status = sending
    ? { icon: '', color: WARN, text: tr('familyDevices.sending'), busy: true }
    : st.pending
      ? {
          icon: '',
          color: WARN,
          text:
            st.label === tr('familyDevices.waitingForConnection')
              ? tr('familyDevices.waitingForDeviceToConnect', { name: d.name })
              : tr('familyDevices.waitingForDevice', { name: d.name }),
          busy: true,
        }
      : d.status === 'unlinking'
        ? { icon: 'alert-circle', color: WARN, text: tr('familyDevices.removingWaiting') }
        : session
          ? {
              icon: 'timer-outline',
              color: T.primary,
              text: childName(session.child_id) + ' · ' + left,
            }
          : !ready
            ? {
                icon: 'alert-circle',
                color: WARN,
                text:
                  d.auth_status === 'approved'
                    ? tr('familyDevices.chooseAppsToPause')
                    : tr('familyDevices.finishScreenTimeSetup'),
              }
            : st.label === tr('familyDevices.deviceUnavailable')
              ? {
                  icon: 'cloud-offline-outline',
                  color: WARN,
                  text: tr('familyDevices.offlineWithSeen', { seen: seen(d, now) }),
                }
              : locked
                ? {
                    icon: 'lock-closed',
                    color: PAUSED,
                    text: tr('familyDevices.appsLockedWithSeen', { seen: seen(d, now) }),
                  }
                : {
                    icon: 'checkmark-circle',
                    color: OK,
                    text: tr('familyDevices.availableWithSeen', { seen: seen(d, now) }),
                  };
  const pendingStart = st.pending?.type === 'START_SESSION' ? st.pending : undefined;
  const who = session ? childName(session.child_id) : '';
  const tone = session
    ? 'running'
    : locked && ready
      ? 'locked'
      : !ready || d.status !== 'active' || st.label === tr('familyDevices.deviceUnavailable')
        ? 'warn'
        : 'ok';
  const shown = session
    ? { ...status, text: tr('familyDevices.childBreakStatus', { name: who, left }) }
    : locked && ready && !st.pending && !sending
      ? { ...status, color: '#7A4FE0' }
      : status;
  const action =
    sending || d.status !== 'active' ? null : pendingStart ? (
      <View style={s.actions}>
        <ActionBtn
          label={tr('common.cancel')}
          icon="close"
          onPress={() => {
            setSending(true);
            void cancelDeviceCommand(pendingStart.id)
              .catch((e) => setError(e.message))
              .finally(() => setSending(false));
          }}
        />
      </View>
    ) : st.pending || !ready ? null : session ? (
      <LockButton mode="disabled" note={tr('familyDevices.lockAppsAfterBreak', { name: who })} />
    ) : locked ? (
      <LockButton mode="unlock" note={tr('familyDevices.appsLockedNote')} onPress={toggleLock} />
    ) : (
      <LockButton mode="lock" note={tr('familyDevices.lockAppsNote')} onPress={toggleLock} />
    );
  return (
    <View style={[{ gap: 10 }, width ? { width } : null]}>
      <DeviceHero
        tablet={d.device_type === 'ipad'}
        name={d.name}
        pill={isDefault ? <DefaultPill /> : null}
        status={shown as any}
        tone={tone}
        onPress={onOpen}
        progress={
          session
            ? Math.max(
                0,
                (Date.parse(session.deadline_at) - now) / (session.granted_seconds * 1000)
              )
            : undefined
        }
        initial={session ? who.slice(0, 1).toUpperCase() : undefined}
        a11y={
          isDefault
            ? tr('familyDevices.deviceDefaultSettingsA11y', { name: d.name, status: shown.text })
            : tr('familyDevices.deviceSettingsA11y', { name: d.name, status: shown.text })
        }
        action={action}
      />
      {failed && !st.pending && failed.type !== 'LOCK_APPS' && failed.type !== 'UNLOCK_APPS' ? (
        <Text style={[s.sub, { color: PAUSED }]}>
          {failed.error || tr('familyDevices.deviceCouldNotDoThat')}
        </Text>
      ) : null}
      {error ? <Text style={[s.sub, { color: PAUSED }]}>{error}</Text> : null}
    </View>
  );
}

function SettingRow({
  label,
  value,
  children,
  onPress,
  danger,
  last,
}: {
  label: string;
  value?: string;
  children?: React.ReactNode;
  onPress?: () => void;
  danger?: boolean;
  last?: boolean;
}) {
  const body = (
    <>
      <Text style={[s.setLabel, danger && { color: PAUSED }]}>{label}</Text>
      {value != null ? (
        <Text style={s.setValue} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {children}
    </>
  );
  return onPress ? (
    <TouchableOpacity
      accessibilityRole="button"
      onPress={onPress}
      style={[s.setRow, !last && s.setLine]}
    >
      {body}
    </TouchableOpacity>
  ) : (
    <View style={[s.setRow, !last && s.setLine]}>{body}</View>
  );
}

/** Settings-style details for rarely changed things: name, default, Screen Time, recovery code, removal. */
function DeviceSettings({
  device,
  isDefault,
  now,
  onBack,
  onClose,
  backLabel,
}: {
  device: FamilyDevice;
  isDefault: boolean;
  now: number;
  onBack: () => void;
  onClose: () => void;
  backLabel?: string;
}) {
  const [name, setName] = useState(device.name),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => setName(device.name), [device.name]);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const rename = () => {
    const n = name.trim();
    if (!n) {
      setName(device.name);
      return;
    }
    if (n !== device.name)
      void act(() => rpc('family_device_rename', { p_device: device.id, p_name: n }));
  };
  const guard = async () => {
    if (
      !(await authenticateGuardian(
        tr('familyDevices.removeDeviceAuthPrompt', { name: device.name })
      ))
    )
      throw Error(tr('familyDevices.confirmAuthToRemove'));
  };
  const remove = () =>
    Alert.alert(
      tr('familyDevices.removeDevicePrompt', { name: device.name }),
      tr('familyDevices.removeDeviceConfirmMsg'),
      [
        { text: tr('common.cancel'), style: 'cancel' },
        {
          text: tr('familyDevices.remove'),
          style: 'destructive',
          onPress: () =>
            void act(async () => {
              await guard();
              await deviceCommand(device.id, 'UNLINK_DEVICE');
            }),
        },
      ]
    );
  const forceRemove = () =>
    Alert.alert(
      tr('familyDevices.forceRemoveTitle'),
      tr('familyDevices.forceRemoveMsg', { code: device.recovery_code }),
      [
        { text: tr('common.cancel'), style: 'cancel' },
        {
          text: tr('familyDevices.removeNow'),
          style: 'destructive',
          onPress: () =>
            void act(async () => {
              await guard();
              await rpc('family_device_remove', { p_device: device.id });
            }),
        },
      ]
    );
  const screenTime =
    device.auth_status === 'approved'
      ? device.auth_kind === 'child'
        ? tr('familyDevices.familySharingChild')
        : tr('familyDevices.thisDevice')
      : device.auth_status === 'denied'
        ? tr('familyDevices.notAllowed')
        : tr('familyDevices.notSetUp');
  return (
    <View style={{ gap: 14 }}>
      {backLabel ? (
        <TouchableOpacity accessibilityRole="button" onPress={onBack} style={s.back}>
          <Ionicons name="chevron-back" size={20} color={T.primary} />
          <Text style={s.backText}>{backLabel}</Text>
        </TouchableOpacity>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconTile
          icon={device.device_type === 'ipad' ? 'tablet-landscape' : 'phone-portrait'}
          color="#4A8CFF"
          size={52}
        />
        <Text style={[s.title, { flex: 1 }]} accessibilityRole="header" numberOfLines={1}>
          {device.name}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tr('common.close')}
          onPress={onClose}
          style={s.closeBtn}
        >
          <Ionicons name="close" size={22} color={T.ink} />
        </TouchableOpacity>
      </View>
      <View style={s.group}>
        <SettingRow label={tr('familyDevices.name')}>
          <TextInput
            style={s.setInput}
            value={name}
            onChangeText={setName}
            onEndEditing={rename}
            returnKeyType="done"
            maxLength={60}
            editable={!busy}
            accessibilityLabel={tr('familyDevices.deviceName')}
          />
        </SettingRow>
        <SettingRow label={tr('familyDevices.defaultDevice')} last>
          <Switch
            value={isDefault}
            disabled={busy}
            trackColor={{ true: T.primary }}
            onValueChange={(v) =>
              void act(() =>
                v
                  ? rpc('family_device_set_default', { p_device: device.id })
                  : rpc('family_device_clear_default', {})
              )
            }
            accessibilityLabel={tr('familyDevices.defaultDevice')}
          />
        </SettingRow>
      </View>
      <View style={s.group}>
        <SettingRow label={tr('familyDevices.screenTime')} value={screenTime} />
        <SettingRow
          label={tr('familyDevices.appsToPause')}
          value={
            device.selection_count ? String(device.selection_count) : tr('familyDevices.noneChosen')
          }
        />
        <SettingRow label={tr('familyDevices.connection')} value={lastSeen(device, now)} last>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void act(() => deviceCommand(device.id, 'REQUEST_STATUS'))}
            style={s.textBtn}
          >
            <Text style={s.link}>{tr('familyDevices.check')}</Text>
          </TouchableOpacity>
        </SettingRow>
      </View>
      <View style={s.group}>
        <SettingRow label={tr('familyDevices.recoveryCode')} value={device.recovery_code} last />
      </View>
      <Text style={s.groupNote}>{tr('familyDevices.recoveryCodeNote')}</Text>
      <View style={s.group}>
        {device.status === 'unlinking' ? (
          <SettingRow
            label={tr('familyDevices.removeNow')}
            danger
            last
            onPress={busy ? undefined : forceRemove}
          />
        ) : (
          <SettingRow
            label={tr('familyDevices.removeDevice')}
            danger
            last
            onPress={busy ? undefined : remove}
          />
        )}
      </View>
      {busy ? <ActivityIndicator color={T.primary} /> : null}
      {error ? <Text style={[s.sub, { color: PAUSED }]}>{error}</Text> : null}
    </View>
  );
}

function AddDevice({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [done, setDone] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const { data, error: e } = await supabase.functions.invoke('watch-pairing', {
        body: { action: 'approve_code', code, satellite: true },
      });
      let message = data?.error;
      if (e || message) {
        try {
          message = message || (await (e as any)?.context?.json())?.error;
        } catch {}
        throw Error(message || tr('familyDevices.invalidCode'));
      }
      setDone(data?.deviceName || tr('familyDevices.fallbackFamilyDevice'));
      familyDevicesChanged();
    } catch (x: any) {
      setError(x.message);
    } finally {
      setBusy(false);
    }
  };
  if (done)
    return (
      <View style={s.card}>
        <Text style={s.rowTitle}>Approve on {done}</Text>
        <Text style={s.sub}>{tr('familyDevices.approveInstructions')}</Text>
        <TouchableOpacity accessibilityRole="button" onPress={onDone} style={s.cta}>
          <Text style={s.ctaText}>{tr('common.done')}</Text>
        </TouchableOpacity>
      </View>
    );
  return (
    <View style={s.card}>
      <Text style={s.rowTitle}>{tr('familyDevices.enterCodeTitle')}</Text>
      <Text style={s.sub}>{tr('familyDevices.enterCodeSub')}</Text>
      <TextInput
        style={s.code}
        value={code}
        onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        maxLength={6}
        placeholder="000000"
        placeholderTextColor="#B7C2BC"
        accessibilityLabel={tr('familyDevices.pairingCode')}
      />
      {error ? <Text style={[s.sub, { color: '#C2413A' }]}>{error}</Text> : null}
      <TouchableOpacity
        accessibilityRole="button"
        disabled={busy || code.length !== 6}
        onPress={() => void submit()}
        style={[s.cta, (busy || code.length !== 6) && { opacity: 0.5 }]}
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={s.ctaText}>{tr('familyDevices.linkDevice')}</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

/** Per-device totals for a set of session rows (recorded session time, not measured app use). */
export function useDeviceNames(devices: FamilyDevice[]) {
  return useMemo(() => {
    const m = new Map<string, string>();
    devices.forEach((d) => m.set(d.id, d.name));
    return (id: string | null | undefined) =>
      id ? m.get(id) || tr('familyDevices.removedDevice') : tr('familyDevices.thisIphone');
  }, [devices]);
}

const s = StyleSheet.create({
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  backText: { color: T.primary, fontSize: 16, fontWeight: '700' },
  title: { fontSize: 28, fontWeight: '900', color: T.ink },
  sub: { fontSize: 12, lineHeight: 17, color: T.muted },
  kicker: { fontSize: 12, fontWeight: '800', color: T.muted, textTransform: 'uppercase' },
  card: { backgroundColor: T.surface, borderRadius: 20, padding: 16, gap: 10, ...CARD_EDGE },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  line: { borderTopWidth: 1, borderTopColor: T.border },
  rowTitle: { fontSize: 16, fontWeight: '800', color: T.ink },
  dot: { width: 10, height: 10, borderRadius: 5 },
  detail: { gap: 10, paddingBottom: 14 },
  input: {
    borderWidth: 1.5,
    borderColor: T.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 44,
    fontSize: 16,
    color: T.ink,
    backgroundColor: '#fff',
  },
  code: {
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
  small: {
    backgroundColor: T.primary,
    borderRadius: 14,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  smallText: { color: '#fff', fontWeight: '800' },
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
    borderRadius: 22,
    minHeight: 44,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: T.border,
    backgroundColor: '#fff',
  },
  ghostText: { fontSize: 15, fontWeight: '800', color: T.ink },
  link: { color: T.primary, fontWeight: '800', fontSize: 13 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: T.primary,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  addBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: T.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 64,
  },
  selectLink: { fontSize: 15, fontWeight: '800', color: T.primary },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: 40,
    gap: 10,
    maxHeight: '85%',
    flexShrink: 1,
  },
  dockCard: {
    width: 80,
    minHeight: 86,
    paddingVertical: 8,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderWidth: 0,
    shadowColor: '#DCE8E1',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  dockName: { fontSize: 12, fontWeight: '800' },
  statBox: {
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 16,
    gap: 12,
    flexDirection: 'row',
    alignItems: 'center',
    ...CARD_EDGE,
  },
  statNum: { fontSize: 19, fontWeight: '900', color: T.ink },
  statOrb: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showAll: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  grabber: {
    width: 38,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D2DAD6',
    alignSelf: 'center',
  },
  sheetTitle: { fontSize: 22, fontWeight: '900', color: T.ink, marginBottom: 4 },
  opt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: T.border,
    padding: 12,
    minHeight: 64,
  },
  optOn: { borderColor: T.primary, backgroundColor: T.primarySoft },
  optIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: T.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optName: { fontSize: 17, fontWeight: '800', color: T.ink },
  optSub: { fontSize: 14, color: T.muted, marginTop: 2 },
  tonalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: T.primarySoft,
    borderRadius: 22,
    paddingHorizontal: 14,
    minHeight: 44,
  },
  tonalText: { color: T.primary, fontWeight: '800', fontSize: 15 },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56 },
  deviceIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#EAF1FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  pill: {
    backgroundColor: T.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  pillText: { color: T.primary, fontSize: 12, fontWeight: '800' },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  statusText: { flexShrink: 1, fontSize: 14, color: T.muted },
  actions: { flexDirection: 'row', gap: 10 },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: T.background,
    paddingHorizontal: 12,
  },
  actionText: { fontSize: 15, fontWeight: '800', color: T.ink },
  textBtn: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 4 },
  info: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: T.surface,
    borderRadius: 16,
    padding: 14,
  },
  group: {
    backgroundColor: T.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    paddingLeft: 16,
  },
  groupNote: { fontSize: 12, lineHeight: 17, color: T.muted, marginTop: -8, paddingHorizontal: 16 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingRight: 16 },
  setLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
  setLabel: { fontSize: 16, color: T.ink, fontWeight: '600' },
  setValue: { flex: 1, textAlign: 'right', fontSize: 16, color: T.muted },
  setInput: { flex: 1, textAlign: 'right', fontSize: 16, color: T.ink, minHeight: 44 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: T.border,
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: 240,
  },
  chipOn: { backgroundColor: T.primary, borderColor: T.primary },
  chipText: { fontSize: 14, fontWeight: '800', color: T.ink },
});
