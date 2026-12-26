import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  AppState,
  StyleSheet,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getWatchStatus, onWatchStatusChange, type WatchStatus } from './modules/watch-link';
import { t as tr } from './i18n';

// What WatchConnectivity can tell us about the Apple Watch paired with this iPhone. iOS reports
// paired / app installed / reachable, but not install progress, so "installing" is a bounded wait.
export type WatchSetup =
  'checking' | 'unsupported' | 'unknown' | 'notPaired' | 'installing' | 'notInstalled' | 'ready';
const CONFIRMED_KEY = 'moodpals.watchAppConfirmed';
const CHECK_MS = 6000,
  INSTALL_WAIT_MS = 90000,
  RECHECK_WAIT_MS = 30000;
const purple = '#6953CA',
  green = '#2E9E6A',
  ink = '#271C49';

export function useWatchSetup(focused: boolean) {
  const [status, setStatus] = useState<WatchStatus>(getWatchStatus);
  // MoodPals was seen installed on the paired watch before: a later "not installed" means it was removed, not that it's installing.
  const [confirmed, setConfirmed] = useState(false);
  const [wait, setWait] = useState<{ from: number; ms: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const opened = useRef(Date.now());
  const refresh = useCallback(() => {
    setStatus(getWatchStatus());
    setNow(Date.now());
  }, []);
  useEffect(() => {
    void AsyncStorage.getItem(CONFIRMED_KEY)
      .then((v) => {
        if (v === '1') setConfirmed(true);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    const sub = onWatchStatusChange((s) => {
      setStatus(s);
      setNow(Date.now());
    });
    const app = AppState.addEventListener('change', (st) => {
      if (st === 'active') refresh();
    });
    return () => {
      sub.remove();
      app.remove();
    };
  }, [refresh]);
  useEffect(() => {
    if (focused) refresh();
  }, [focused, refresh]);
  const waitingForInstall = status.activated && status.paired && !status.installed && !confirmed;
  useEffect(() => {
    if (status.activated && status.paired && status.installed) {
      setConfirmed(true);
      setWait(null);
      void AsyncStorage.setItem(CONFIRMED_KEY, '1').catch(() => {});
    } else if (status.activated && !status.paired) {
      setConfirmed(false);
      setWait(null);
      void AsyncStorage.removeItem(CONFIRMED_KEY).catch(() => {});
    }
  }, [status.activated, status.paired, status.installed]);
  useEffect(() => {
    if (waitingForInstall && !wait) setWait({ from: Date.now(), ms: INSTALL_WAIT_MS });
  }, [waitingForInstall, wait]);
  // Wake up once when a bounded wait ends so the card moves on instead of spinning forever.
  const deadline =
    !status.activated && status.supported
      ? opened.current + CHECK_MS
      : waitingForInstall && wait
        ? wait.from + wait.ms
        : null;
  useEffect(() => {
    if (deadline === null) return;
    const t = setTimeout(refresh, Math.max(0, deadline - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [deadline, refresh]);
  let setup: WatchSetup;
  if (!status.supported) setup = 'unsupported';
  else if (!status.activated)
    setup = confirmed ? 'ready' : now >= opened.current + CHECK_MS ? 'unknown' : 'checking';
  else if (!status.paired) setup = 'notPaired';
  else if (status.installed) setup = 'ready';
  else if (confirmed) setup = 'notInstalled';
  else setup = wait && now >= wait.from + wait.ms ? 'notInstalled' : 'installing';
  const checkAgain = useCallback(() => {
    opened.current = Date.now();
    const s = getWatchStatus();
    setStatus(s);
    setNow(Date.now());
    if (s.activated && s.paired && !s.installed) setWait({ from: Date.now(), ms: RECHECK_WAIT_MS });
  }, []);
  return { setup, status, checkAgain };
}

const INSTALL_STEPS = () => [
  tr('watchSetupStatus.openWatchApp'),
  tr('watchSetupStatus.myWatchTab'),
  tr('watchSetupStatus.tapInstallMoodPals'),
];
const PAIR_STEPS = () => [
  tr('watchSetupStatus.openWatchApp'),
  tr('watchSetupStatus.tapPairNewWatch'),
  tr('watchSetupStatus.installsAutomatically'),
];

function Steps({ steps }: { steps: string[] }) {
  return (
    <View style={{ gap: 6 }}>
      {steps.map((t, i) => (
        <View key={t} style={{ flexDirection: 'row', gap: 8 }}>
          <View style={st.num}>
            <Text style={st.numText}>{i + 1}</Text>
          </View>
          <Text style={[st.body, { flex: 1 }]}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

export function WatchSetupCard({
  setup,
  linked,
  onLink,
  onCheckAgain,
}: {
  setup: WatchSetup;
  linked: boolean | null;
  onLink?: () => void;
  onCheckAgain: () => void;
}) {
  const icon = (name: React.ComponentProps<typeof Ionicons>['name'], color: string, bg: string) => (
    <View style={[st.icon, { backgroundColor: bg }]}>
      <Ionicons name={name} size={24} color={color} />
    </View>
  );
  const head = (title: string, body: string, left: React.ReactNode, right?: React.ReactNode) => (
    <View style={st.row}>
      {left}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={st.title} accessibilityRole="header">
          {title}
        </Text>
        <Text style={st.body}>{body}</Text>
      </View>
      {right}
    </View>
  );
  const again = (
    <TouchableOpacity accessibilityRole="button" onPress={onCheckAgain} style={st.secondary}>
      <Text style={st.secondaryText}>{tr('watchSetupStatus.checkAgain')}</Text>
    </TouchableOpacity>
  );
  if (setup === 'checking')
    return (
      <View style={st.card}>
        {head(
          tr('watchSetupStatus.checkingWatch'),
          tr('watchSetupStatus.oneMoment'),
          icon('watch-outline', purple, '#F0ECFA'),
          <ActivityIndicator color={purple} />
        )}
      </View>
    );
  // Single source of truth: once a Watch is already linked to this account, never show contradictory "Not Connected" instructions.
  if (linked === true)
    return (
      <View style={[st.card, st.linkedCard]}>
        {head(
          tr('watchSetupStatus.appleWatchReady'),
          tr('watchSetupStatus.readyAndLinked'),
          icon('checkmark-circle', '#23966A', '#E3F7EE'),
          <View style={st.autoSyncPill}>
            <View style={st.autoSyncDot} />
            <Text style={st.autoSyncText}>{tr('watchSetupStatus.autoSyncBadge')}</Text>
          </View>
        )}
      </View>
    );
  if (setup === 'ready')
    return (
      <View style={st.card}>
        {head(
          tr('watchSetupStatus.appleWatchReady'),
          linked ? tr('watchSetupStatus.readyAndLinked') : tr('watchSetupStatus.readyToUse'),
          icon('checkmark-circle', green, '#E3F5EC')
        )}
        {linked === false && onLink ? (
          <>
            <Text style={st.body}>{tr('watchSetupStatus.linkToSync')}</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tr('watchSetupStatus.linkThisWatchA11y')}
              onPress={onLink}
              style={st.primary}
            >
              <Text style={st.primaryText}>{tr('watchSetupStatus.linkMyWatch')}</Text>
            </TouchableOpacity>
          </>
        ) : null}
      </View>
    );
  if (setup === 'installing')
    return (
      <View style={st.card}>
        {head(
          tr('watchSetupStatus.settingUpWatch'),
          tr('watchSetupStatus.installingOnWatch'),
          icon('watch-outline', purple, '#F0ECFA'),
          <ActivityIndicator
            color={purple}
            accessibilityLabel={tr('watchSetupStatus.waitingForWatch')}
          />
        )}
        <Text style={st.note}>{tr('watchSetupStatus.keepCloseNote')}</Text>
      </View>
    );
  if (setup === 'notInstalled')
    return (
      <View style={st.card}>
        {head(
          tr('watchSetupStatus.installMoodPals'),
          tr('watchSetupStatus.watchPairedNotInstalled'),
          icon('download-outline', purple, '#F0ECFA')
        )}
        <Steps steps={INSTALL_STEPS()} />
        <Text style={st.note}>{tr('watchSetupStatus.tipAutoInstall')}</Text>
        {again}
      </View>
    );
  if (setup === 'notPaired')
    return (
      <View style={st.card}>
        {head(
          tr('watchSetupStatus.watchNotConnected'),
          tr('watchSetupStatus.pairWatchInstructions'),
          icon('watch-outline', '#9A90B0', '#F1EFF5')
        )}
        <Steps steps={PAIR_STEPS()} />
        <Text style={st.note}>{tr('watchSetupStatus.familyWatchNote')}</Text>
        {again}
      </View>
    );
  if (setup === 'unknown')
    return (
      <View style={st.card}>
        {head(
          tr('watchSetupStatus.couldNotCheck'),
          tr('watchSetupStatus.openWatchAppVerify'),
          icon('watch-outline', '#9A90B0', '#F1EFF5')
        )}
        {again}
      </View>
    );
  return (
    <View style={st.card}>
      {head(
        tr('watchSetupStatus.needsIPhone'),
        tr('watchSetupStatus.needsIPhoneDesc'),
        icon('watch-outline', '#9A90B0', '#F1EFF5')
      )}
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    backgroundColor: 'white',
    borderRadius: 22,
    padding: 16,
    gap: 12,
    borderWidth: 2,
    borderColor: '#F1EDFB',
    shadowColor: '#E3DCF2',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  linkedCard: {
    backgroundColor: '#F7FCF9',
    borderColor: '#CDEBDD',
    shadowColor: '#CDEBDD',
  },
  autoSyncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E3F7EE',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  autoSyncDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#23966A',
  },
  autoSyncText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1F7A57',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  title: { fontWeight: '900', fontSize: 16, color: ink },
  body: { fontSize: 13, lineHeight: 19, color: '#6F6684' },
  note: { fontSize: 12, lineHeight: 18, color: '#8A819E' },
  num: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#F0ECFA',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 0,
  },
  numText: { fontSize: 11, fontWeight: '900', color: purple },
  primary: {
    backgroundColor: purple,
    borderRadius: 18,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#4B39A0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 5 },
  },
  primaryText: { color: 'white', fontWeight: '900' },
  secondary: {
    alignSelf: 'flex-start',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCD5EA',
    paddingHorizontal: 16,
    minHeight: 40,
    justifyContent: 'center',
  },
  secondaryText: { color: purple, fontWeight: '800' },
});
