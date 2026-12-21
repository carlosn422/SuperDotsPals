import { useCallback, useEffect, useRef, useState } from 'react';
import { moodLabel } from './LittleSignalsData';
import {
  AppState,
  Image,
  Linking,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Modal,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { CARD_EDGE } from './MoodMascot';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { usePlus } from './PlusStore';
import { supabase } from './supabase';
import { FEATURE_FLAGS } from './FeatureFlags';
import { FamilyWatchEditor, onFamilyChildrenChanged } from './FamilyScreenBreak';
import { MASCOT_PREVIEW_FRAMES } from './MascotPreviewAssets';
import { requireOptionalNativeModule } from 'expo';
import {
  SectionHeader,
  WATCH_CARD,
  WATCH_DANGER,
  WATCH_HERO,
  WATCH_ROW,
  WatchColorSheet,
  WatchImage,
  WatchRow,
  colorName,
  isWatchColor,
} from './WatchArt';

export type FamilyProfile = {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string | null;
  connected: boolean;
  mood: string | null;
  moodAt: string | null;
  watchColor?: string | null;
};
const purple = '#6953CA',
  red = '#C64F67';
// Every mounted Family Watches list reloads when any screen adds or removes a profile.
const listeners = new Set<() => void>();
export function familyProfilesChanged() {
  listeners.forEach((l) => l());
}
const DELETED_ITEMS = () => [
  tr('familyWatches.deletedItemLinkedProfile'),
  tr('familyWatches.deletedItemMoodHistory'),
  tr('familyWatches.deletedItemEmojiReactions'),
  tr('familyWatches.deletedItemNotifications'),
  tr('familyWatches.deletedItemCircleRecipients'),
  tr('familyWatches.deletedItemWatchPairing'),
  tr('familyWatches.deletedItemOtherData'),
];

export async function familyCall(action: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke('family-profiles', {
    body: { action, ...extra },
  });
  if (error || data?.error) {
    let message = data?.error;
    try {
      message = message || (await (error as any)?.context?.json())?.error;
    } catch {}
    throw Error(message || tr('familyWatches.requestFailed'));
  }
  return data;
}

export function useFamilyProfiles(enabled = true) {
  const [profiles, setProfiles] = useState<FamilyProfile[]>([]),
    [slots, setSlots] = useState(1),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(''),
    [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const d = await familyCall('list');
      setProfiles(d.profiles || []);
      setSlots(d.slots || 1);
      setLoaded(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    void load();
    const reload = () => {
      void load();
    };
    listeners.add(reload);
    const appState = AppState.addEventListener('change', (st) => {
      if (st === 'active') reload();
    });
    return () => {
      listeners.delete(reload);
      appState.remove();
    };
  }, [load, enabled]);
  return { profiles, slots, loading, error, load, loaded };
}

// Family Watches section shown under Connected devices.
export default function FamilyWatches({
  reloadKey,
  onAdd,
}: {
  reloadKey: number;
  onAdd?: () => void;
}) {
  const { profiles, slots, loading, error, load } = useFamilyProfiles(
    FEATURE_FLAGS.childMoodProfiles
  );
  const { isPlus, showPaywall } = usePlus();
  const [managing, setManaging] = useState<FamilyProfile | null>(null),
    [notice, setNotice] = useState('');
  useEffect(() => {
    if (FEATURE_FLAGS.childMoodProfiles && reloadKey) void load();
  }, [reloadKey, load]);
  if (!FEATURE_FLAGS.childMoodProfiles) return null;
  const full = profiles.length >= slots;
  return (
    <View style={{ gap: 10 }}>
      <SectionHeader
        title={tr('familyWatches.title')}
        action={tr('familyWatches.addFamilyWatch')}
        disabled={full && (isPlus || slots > 1)}
        onAction={() => (full ? showPaywall('family') : onAdd?.())}
      />
      <Text style={styles.sub}>
        Family Setup watches link as their own mood-only profile under your account.{' '}
        {profiles.length}/{slots} used.
      </Text>
      {notice ? (
        <Text style={[styles.sub, { color: '#2E8B57', fontWeight: '700' }]}>{notice}</Text>
      ) : null}
      {error ? <Text style={[styles.sub, { color: red }]}>{error}</Text> : null}
      <View style={{ gap: 10 }}>
        {loading && profiles.length === 0 ? <ActivityIndicator color={purple} /> : null}
        {!loading && profiles.length === 0 && !error ? (
          <Text style={[styles.sub, { paddingVertical: 8 }]}>
            {tr('familyWatches.noWatchesLinked')}
          </Text>
        ) : null}
        {profiles.map((p, i) => (
          <WatchRow
            key={p.id}
            last={i === profiles.length - 1}
            color={isWatchColor(p.watchColor) ? p.watchColor : null}
            name={shortProfileName(p.name)}
            title={p.name}
            label={tr('familyWatches.manageProfileA11y', { name: p.name })}
            lines={[
              tr('familyWatches.linkedToProfile', { name: shortProfileName(p.name) }),
              tr('familyWatches.moodOnlyFamilyWatch'),
              p.connected ? '' : tr('familyWatches.watchNotLinked'),
              isWatchColor(p.watchColor) ? '' : tr('familyWatches.chooseColorInManage'),
            ]}
            onPress={() => {
              setNotice('');
              setManaging(p);
            }}
          />
        ))}
      </View>
      {managing ? (
        <FamilyWatchEditor
          profile={managing}
          onClose={() => setManaging(null)}
          onDeleted={async () => {
            setManaging(null);
            await load();
            familyProfilesChanged();
            setNotice(tr('familyWatches.permanentlyRemovedNotice', { name: managing.name }));
          }}
        />
      ) : null}
    </View>
  );
}

import WatchShareGroup from './WatchShareGroup';
import { t as tr, locale } from './i18n';
export function ManageFamilyProfile({
  profile,
  onClose,
  onDeleted,
}: {
  profile: FamilyProfile;
  onClose: () => void;
  onDeleted: () => void | Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false),
    [typed, setTyped] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [color, setColor] = useState(isWatchColor(profile.watchColor) ? profile.watchColor : null),
    [recoloring, setRecoloring] = useState(false);
  const scroll = useRef<ScrollView>(null),
    renameY = useRef(0);
  const [name, setName] = useState(profile.name),
    [renaming, setRenaming] = useState(false),
    [draft, setDraft] = useState(''),
    [savingName, setSavingName] = useState(false),
    [nameError, setNameError] = useState('');
  async function saveName() {
    const next = draft.replace(/\s+/g, ' ').trim();
    if (!next || savingName) return;
    setSavingName(true);
    setNameError('');
    try {
      const d = await familyCall('rename', { profileId: profile.id, name: next });
      setName(d?.name || next);
      setRenaming(false);
      familyProfilesChanged();
    } catch (e: any) {
      setNameError(e.message);
    } finally {
      setSavingName(false);
    }
  }
  async function saveColor(c: NonNullable<typeof color>) {
    await familyCall('set_color', { profileId: profile.id, color: c });
    setColor(c);
    familyProfilesChanged();
  }
  async function remove() {
    if (typed !== 'DELETE' || busy) return;
    setBusy(true);
    setError('');
    try {
      const d = await familyCall('remove', { profileId: profile.id, confirm: 'DELETE' });
      if (d?.deleted !== true) throw Error(tr('familyWatches.removalNotConfirmed'));
      await onDeleted();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={busy ? undefined : onClose}
    >
      <ScrollView
        ref={scroll}
        style={{ backgroundColor: '#F4FAF6' }}
        contentContainerStyle={{ padding: 20, gap: 12 }}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity
          disabled={busy}
          onPress={onClose}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
        >
          <Ionicons name="chevron-back" size={22} color="#1D2B33" />
          <Text style={{ color: '#1D2B33', fontWeight: '800', fontSize: 16 }}>
            {tr('familyWatches.watchesBack')}
          </Text>
        </TouchableOpacity>
        <View style={WATCH_HERO}>
          <WatchImage color={color} name={shortProfileName(name)} width={130} />
          <Text style={styles.title}>{name}</Text>
        </View>
        <View style={WATCH_CARD}>
          <Text style={{ color: '#6E7D86', fontSize: 13 }}>
            {tr('familyWatches.profileLabel')}{' '}
            <Text style={{ color: '#1D2B33', fontWeight: '700' }}>
              {tr('familyWatches.familyWatchMoodOnly')}
            </Text>
          </Text>
          <Text style={{ color: '#6E7D86', fontSize: 13 }}>
            {tr('familyWatches.statusLabel')}{' '}
            <Text style={{ color: '#1D2B33', fontWeight: '700' }}>
              {profile.connected
                ? tr('familyWatches.statusLinked')
                : tr('familyWatches.statusNotLinked')}
              {profile.lastSeenAt
                ? ' · ' +
                  tr('familyWatches.lastActiveDate', {
                    date: new Date(profile.lastSeenAt).toLocaleDateString(),
                  })
                : ''}
            </Text>
          </Text>
          <Text style={{ color: '#6E7D86', fontSize: 13 }}>
            {tr('familyWatches.latestMoodLabel')}{' '}
            <Text style={{ color: '#1D2B33', fontWeight: '700' }}>
              {profile.mood
                ? moodLabel(profile.mood) +
                  ' · ' +
                  new Date(profile.moodAt || '').toLocaleTimeString(locale(), {
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : tr('familyWatches.noneYet')}
            </Text>
          </Text>
          <Text style={{ color: '#6E7D86', fontSize: 12, lineHeight: 17 }}>
            {tr('familyWatches.healthDataDisclaimer')}
          </Text>
        </View>
        <WatchShareGroup kind="family" id={profile.id} />
        {!renaming ? (
          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              setDraft(shortProfileName(name));
              setNameError('');
              setRenaming(true);
            }}
            style={WATCH_ROW}
          >
            <Ionicons
              name="pencil-outline"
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
              {tr('familyWatches.nameLabel')}
            </Text>
            <Text style={{ color: '#6E7D86' }}>{shortProfileName(name)}</Text>
            <Ionicons name="chevron-forward" size={17} color="#6E7D86" />
          </TouchableOpacity>
        ) : (
          <View
            style={styles.card}
            onLayout={(e) => {
              renameY.current = e.nativeEvent.layout.y;
            }}
          >
            <Text style={[styles.sub, { fontWeight: '700' }]}>
              {tr('familyWatches.nameSubtext')}
            </Text>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              maxLength={40}
              autoFocus
              autoCapitalize="words"
              returnKeyType="done"
              onSubmitEditing={() => void saveName()}
              onFocus={() =>
                setTimeout(
                  () =>
                    scroll.current?.scrollTo({
                      y: Math.max(0, renameY.current - 16),
                      animated: true,
                    }),
                  300
                )
              }
              editable={!savingName}
              placeholder={tr('familyWatches.namePlaceholder')}
              style={styles.input}
              accessibilityLabel={tr('familyWatches.watchNameA11y')}
            />
            {nameError ? <Text style={[styles.sub, { color: red }]}>{nameError}</Text> : null}
            <TouchableOpacity
              accessibilityRole="button"
              disabled={!draft.trim() || savingName}
              style={[styles.button, { opacity: draft.trim() && !savingName ? 1 : 0.45 }]}
              onPress={() => void saveName()}
            >
              {savingName ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text style={styles.buttonText}>{tr('familyWatches.saveName')}</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              disabled={savingName}
              onPress={() => {
                setRenaming(false);
                setNameError('');
              }}
            >
              <Text style={{ color: purple, fontWeight: '800', textAlign: 'center' }}>
                {tr('common.cancel')}
              </Text>
            </TouchableOpacity>
          </View>
        )}
        {profile.connected ? (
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
              {tr('familyWatches.watchColor')}
            </Text>
            <Text style={{ color: '#6E7D86' }}>
              {color ? colorName(color) : tr('familyWatches.chooseColor')}
            </Text>
            <Ionicons name="chevron-forward" size={17} color="#6E7D86" />
          </TouchableOpacity>
        ) : null}
        <WatchColorSheet
          visible={recoloring}
          name={shortProfileName(name)}
          initial={color}
          onSave={saveColor}
          onClose={() => setRecoloring(false)}
        />
        {!confirming ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setConfirming(true)}
            style={WATCH_DANGER}
          >
            <Ionicons name="trash-outline" size={18} color={red} />
            <Text style={{ color: red, fontWeight: '900', fontSize: 15 }}>
              {tr('familyWatches.removeFamilyWatch')}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={[styles.card, { borderColor: '#F1C7D0' }]}>
            <Text style={{ fontWeight: '900', color: red }}>Permanently remove {name}?</Text>
            <Text style={styles.sub}>{tr('familyWatches.removeExplanation')}</Text>
            {DELETED_ITEMS().map((i) => (
              <Text key={i} style={styles.sub}>
                • {i}
              </Text>
            ))}
            <Text style={styles.sub}>{tr('familyWatches.removeExplanationDetailed')}</Text>
            <Text style={[styles.sub, { fontWeight: '700' }]}>
              {tr('familyWatches.typeDeleteToConfirm')}
            </Text>
            <TextInput
              value={typed}
              onChangeText={setTyped}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="DELETE"
              editable={!busy}
              style={styles.input}
              accessibilityLabel={tr('familyWatches.typeDeleteToConfirmA11y')}
            />
            {error ? <Text style={[styles.sub, { color: red }]}>{error}</Text> : null}
            <TouchableOpacity
              disabled={typed !== 'DELETE' || busy}
              style={[
                styles.button,
                { backgroundColor: red, opacity: typed === 'DELETE' && !busy ? 1 : 0.45 },
              ]}
              onPress={() => void remove()}
            >
              {busy ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text style={styles.buttonText}>{tr('familyWatches.permanentlyRemove')}</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              disabled={busy}
              onPress={() => {
                setConfirming(false);
                setTyped('');
                setError('');
              }}
            >
              <Text style={{ color: purple, fontWeight: '800', textAlign: 'center' }}>
                {tr('common.cancel')}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  familyAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#F1EEFB',
    borderRadius: 16,
    paddingVertical: 12,
  },
  familyActionText: { fontWeight: '800', fontSize: 14, color: purple },
  title: { fontWeight: '900', fontSize: 20, color: '#251C45' },
  sub: { fontSize: 12, lineHeight: 19, color: '#807694' },
  button: { backgroundColor: purple, borderRadius: 14, padding: 14, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: '900' },
  card: { backgroundColor: 'white', borderRadius: 16, padding: 15, gap: 8, ...CARD_EDGE },
  chip: {
    borderWidth: 1,
    borderColor: '#E2DCEC',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: 'white',
  },
  input: {
    borderWidth: 1,
    borderColor: '#E2DCEC',
    borderRadius: 12,
    padding: 12,
    fontWeight: '800',
    letterSpacing: 2,
    color: '#271C49',
  },
});

export const MASCOT_ID: Record<string, string> = {
  joyful: 'joy',
  calm: 'disgust',
  disgust: 'disgust',
  sad: 'sadness',
  angry: 'anger',
  anxious: 'fear',
  tired: 'tired',
};
type MoodRow = { mood: string; occurred_at: string };

export function shortProfileName(name: string) {
  return (
    name
      .replace(/[’']s\s+Apple\s+Watch$/i, '')
      .replace(/\s*Apple\s+Watch$/i, '')
      .trim() || name
  );
}

// Native map only exists in builds that include expo-maps; older dev builds skip the map.
const Maps: typeof import('expo-maps') | null = requireOptionalNativeModule('ExpoMaps')
  ? require('expo-maps')
  : null;
type WatchLocation = { latitude: number; longitude: number; recorded_at: string };
function updatedLabel(at: string) {
  const d = new Date(at),
    now = new Date(),
    time = d.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return tr('familyWatches.todayAtTime', { time });
  if (diff === 1) return tr('familyWatches.yesterdayAtTime', { time });
  return (
    d.toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric' }) +
    ', ' +
    time
  );
}
export function FamilyLocation({
  profileId,
  name,
  tick,
  requestFresh = false,
}: {
  profileId: string;
  name: string;
  tick: number;
  requestFresh?: boolean;
}) {
  const [loc, setLoc] = useState<WatchLocation | null | undefined>(undefined);
  const [fresh, setFresh] = useState<'idle' | 'updating' | 'done' | 'missed'>('idle');
  useEffect(() => {
    if (!FEATURE_FLAGS.childLocationTracking) return;
    let live = true;
    void supabase.rpc('family_watch_location', { p_profile: profileId }).then(({ data, error }) => {
      if (live) setLoc(error ? null : ((data as WatchLocation[]) || [])[0] || null);
    });
    return () => {
      live = false;
    };
  }, [profileId, tick]);
  // Opening the profile asks the kid's watch for a new GPS point. The watch answers while its app is open; the last spot stays until then.
  useEffect(() => {
    if (!FEATURE_FLAGS.childLocationTracking || !requestFresh) return;
    let live = true,
      timer: ReturnType<typeof setTimeout> | undefined;
    const askedAt = Date.now();
    void supabase
      .rpc('family_watch_request_location', { p_profile: profileId })
      .then(({ error }) => {
        if (!live || error) return;
        setFresh('updating');
        const poll = (n: number) => {
          timer = setTimeout(async () => {
            const { data } = await supabase.rpc('family_watch_location', { p_profile: profileId });
            if (!live) return;
            const row = ((data as WatchLocation[]) || [])[0];
            if (row && Date.parse(row.recorded_at) >= askedAt - 5000) {
              setLoc(row);
              setFresh('done');
              return;
            }
            if (n >= 6) {
              setFresh('missed');
              timer = setTimeout(() => {
                if (live) setFresh('idle');
              }, 4000);
              return;
            }
            poll(n + 1);
          }, 5000);
        };
        poll(1);
      });
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [profileId, requestFresh]);
  if (!FEATURE_FLAGS.childLocationTracking || loc === undefined) return null;
  const note =
    fresh === 'updating'
      ? tr('familyWatches.askingWatchForSpot', { name })
      : fresh === 'done'
        ? tr('familyWatches.justUpdatedFromWatch', { name })
        : tr('familyWatches.locationFromLastMoodOrOpen', { name });
  const openFindMy = () => {
    void Linking.openURL('findmy://')
      .catch(() => Linking.openURL('https://www.icloud.com/find'))
      .catch(() => {});
  };
  const openInMaps = () => {
    if (loc)
      void Linking.openURL(
        'https://maps.apple.com/?ll=' +
          loc.latitude +
          ',' +
          loc.longitude +
          '&q=' +
          encodeURIComponent(name)
      ).catch(() => {});
  };
  return (
    <View style={[styles.card, { gap: 10 }]}>
      {loc && Maps ? (
        <View style={{ height: 220, borderRadius: 16, overflow: 'hidden' }}>
          <Maps.AppleMaps.View
            style={{ flex: 1 }}
            cameraPosition={{
              coordinates: { latitude: loc.latitude, longitude: loc.longitude },
              zoom: 15,
            }}
            markers={[
              {
                id: profileId,
                coordinates: { latitude: loc.latitude, longitude: loc.longitude },
                title: name,
                tintColor: purple,
              },
            ]}
            onMapClick={openInMaps}
            onMarkerClick={openInMaps}
          />
        </View>
      ) : null}
      {loc ? (
        <Text style={[styles.sub, { fontWeight: '700', color: '#2E2A44' }]}>
          Last updated {updatedLabel(loc.recorded_at)}
        </Text>
      ) : (
        <Text style={[styles.sub, { fontWeight: '700', color: '#2E2A44' }]}>
          {tr('familyWatches.noLocationYet')}
        </Text>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {fresh === 'updating' ? <ActivityIndicator size="small" color={purple} /> : null}
        <Text style={[styles.sub, { flex: 1 }]}>
          {note}
          {loc && Maps && fresh !== 'updating' ? ' ' + tr('familyWatches.tapMapForDirections') : ''}
        </Text>
      </View>
      {fresh === 'missed' ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.sub, { fontSize: 13, color: '#9A95AE' }]}
        >
          {tr('familyWatches.deviceOffline')}
        </Text>
      ) : null}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={tr('familyWatches.openFindMy')}
        onPress={openFindMy}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          minHeight: 44,
          borderRadius: 22,
          backgroundColor: '#F1ECFF',
        }}
      >
        <Ionicons name="locate" size={18} color={purple} />
        <Text style={{ fontWeight: '900', color: purple, fontSize: 15 }}>
          {tr('familyWatches.openFindMy')}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

/** "2 h ago" style time for a kid's latest mood. */
export function moodAgo(at: string) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60000));
  if (m < 1) return tr('familyWatches.justNow');
  if (m < 60) return tr('familyWatches.minutesAgo', { count: m });
  const h = Math.round(m / 60);
  if (h < 24) return tr('familyWatches.hoursAgo', { count: h });
  const d = Math.round(h / 24);
  return d === 1 ? tr('familyWatches.yesterday') : tr('familyWatches.daysAgo', { count: d });
}

// Kids' moods the parent hasn't looked at yet show a red dot (moods older than a day never do).
const SEEN_KEY = 'moodpals.familyMoodSeen';
let seenMap: Record<string, string> | null = null;
const seenListeners = new Set<() => void>();
async function loadSeen() {
  if (seenMap) return seenMap;
  try {
    seenMap = JSON.parse((await AsyncStorage.getItem(SEEN_KEY)) || '{}') || {};
  } catch {
    seenMap = {};
  }
  return seenMap as Record<string, string>;
}
export function markFamilyMoodSeen(profileId: string, moodAt: string | null | undefined) {
  if (!moodAt) return;
  void loadSeen().then((m) => {
    if (m[profileId] === moodAt) return;
    m[profileId] = moodAt;
    void AsyncStorage.setItem(SEEN_KEY, JSON.stringify(m));
    seenListeners.forEach((f) => f());
  });
}
export function useFamilyMoodSeen() {
  const [map, setMap] = useState<Record<string, string> | null>(seenMap ? { ...seenMap } : null);
  useEffect(() => {
    const f = () => setMap({ ...(seenMap || {}) });
    void loadSeen().then(f);
    seenListeners.add(f);
    return () => {
      seenListeners.delete(f);
    };
  }, []);
  return (profileId: string | null | undefined, moodAt: string | null | undefined) => {
    if (!map || !profileId || !moodAt) return false;
    const t = Date.parse(moodAt);
    if (Date.now() - t > 864e5) return false;
    return !map[profileId] || Date.parse(map[profileId]) < t;
  };
}

/** Still image of the mood pal (no animation), for small faces. */
export function PalFace({ mood, size }: { mood: string; size: number }) {
  const id = (MASCOT_ID[mood.toLowerCase()] || 'joy') as keyof typeof MASCOT_PREVIEW_FRAMES;
  const frame = (MASCOT_PREVIEW_FRAMES[id] || MASCOT_PREVIEW_FRAMES.joy)[0];
  return (
    <Image
      source={frame}
      style={{ width: size, height: size }}
      resizeMode="contain"
      accessibilityIgnoresInvertColors
    />
  );
}

const FACE_TINTS = ['#E4F6EA', '#EAF1FF', '#FFF1DC', '#F4EBFF'],
  FACE_INK = ['#2E9A6B', '#3F6FD8', '#C77A12', '#7B4FD0'];

/** Today: one row of round kid faces with their latest mood pal. Tap one to open that kid in Family. */
export function FamilyFaces({ onOpen }: { onOpen: (childId: string) => void }) {
  const { profiles } = useFamilyProfiles(FEATURE_FLAGS.childMoodProfiles);
  const isNew = useFamilyMoodSeen();
  const [kids, setKids] = useState<{ id: string; name: string; profile_user_id: string | null }[]>(
    []
  );
  useEffect(() => {
    if (!FEATURE_FLAGS.childMoodProfiles) return;
    const fetch = () => {
      void supabase
        .from('family_children')
        .select('id,name,profile_user_id')
        .eq('watch_only', false)
        .order('created_at')
        .then(({ data }) => {
          if (data) setKids(data as any);
        });
    };
    fetch();
    const off = onFamilyChildrenChanged(fetch);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') fetch();
    });
    return () => {
      off();
      sub.remove();
    };
  }, []);
  if (!FEATURE_FLAGS.childMoodProfiles || !kids.length) return null;
  return (
    <View style={[styles.card, { paddingVertical: 14, gap: 10 }]}>
      <Text
        style={{ fontSize: 17, fontWeight: '900', color: '#1D2B33' }}
        accessibilityRole="header"
      >
        {tr('familyWatches.familySection')}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 14, paddingRight: 4 }}
      >
        {kids.map((k, i) => {
          const p = profiles.find((x) => x.id === k.profile_user_id),
            fresh = isNew(p?.id, p?.moodAt),
            t = i % FACE_TINTS.length;
          return (
            <TouchableOpacity
              key={k.id}
              accessibilityRole="button"
              accessibilityLabel={tr('familyWatches.kidAvatarA11y', {
                name: k.name,
                mood: p?.mood
                  ? tr('familyWatches.kidFeelsMood', {
                      mood: moodLabel(p.mood),
                      time: p.moodAt
                        ? tr('familyWatches.commaTime', { time: moodAgo(p.moodAt) })
                        : '',
                    })
                  : '',
                fresh: fresh ? tr('familyWatches.newMoodTag') : '',
              })}
              accessibilityHint={tr('familyWatches.opensInFamilyHint')}
              onPress={() => onOpen(k.id)}
              style={{ alignItems: 'center', gap: 5, width: 64 }}
            >
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  backgroundColor: FACE_TINTS[t],
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {p?.mood ? (
                  <PalFace mood={p.mood} size={46} />
                ) : (
                  <Text style={{ fontSize: 22, fontWeight: '900', color: FACE_INK[t] }}>
                    {k.name.slice(0, 1).toUpperCase()}
                  </Text>
                )}
                {fresh ? (
                  <View
                    style={{
                      position: 'absolute',
                      right: 1,
                      top: 1,
                      width: 14,
                      height: 14,
                      borderRadius: 7,
                      backgroundColor: '#E5484D',
                      borderWidth: 2,
                      borderColor: '#fff',
                    }}
                  />
                ) : null}
              </View>
              <Text style={{ fontSize: 12, fontWeight: '800', color: '#1D2B33' }} numberOfLines={1}>
                {shortProfileName(k.name)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Family kid page: the kid's latest mood and one-tap Signal, Chat and Screen Break. */
export function KidMoodCard({
  profileId,
  name,
  onSignal,
  onChat,
  onScreenBreak,
  onLocation,
}: {
  profileId: string;
  name: string;
  onSignal?: () => void;
  onChat?: () => void;
  onScreenBreak?: () => void;
  onLocation?: () => void;
}) {
  const [latest, setLatest] = useState<MoodRow | null | undefined>(undefined),
    [tick, setTick] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setTick((t) => t + 1);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!FEATURE_FLAGS.childMoodProfiles) return;
    let live = true;
    void supabase
      .rpc('family_profile_moods', { p_profile: profileId, p_limit: 1 })
      .then(({ data, error }) => {
        if (!live) return;
        const row = error ? null : ((data as MoodRow[]) || [])[0] || null;
        setLatest(row);
      });
    return () => {
      live = false;
    };
  }, [profileId, tick]);
  if (!FEATURE_FLAGS.childMoodProfiles) return null;
  const action = (icon: any, label: string, color: string, tint: string, fn?: () => void) =>
    fn ? (
      <TouchableOpacity
        key={label}
        accessibilityRole="button"
        accessibilityLabel={tr('familyWatches.actionForNameA11y', { label, name })}
        onPress={fn}
        style={{
          flex: 1,
          height: 42,
          borderRadius: 21,
          backgroundColor: tint,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
        }}
      >
        <Ionicons name={icon} size={16} color={color} />
        <Text style={{ fontSize: 13, fontWeight: '800', color }} numberOfLines={1}>
          {label}
        </Text>
      </TouchableOpacity>
    ) : null;
  return (
    <View style={[styles.card, { gap: 14 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View
          style={{
            width: 76,
            height: 76,
            borderRadius: 38,
            backgroundColor: '#F1EEFB',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {latest === undefined ? (
            <ActivityIndicator color={purple} />
          ) : latest ? (
            <PalFace mood={latest.mood} size={66} />
          ) : (
            <Ionicons name="happy-outline" size={34} color={purple} />
          )}
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontSize: 12, fontWeight: '800', color: '#7A6FA8' }}>{name} feels</Text>
          <Text style={{ fontSize: 22, fontWeight: '900', color: '#271C49' }} numberOfLines={1}>
            {latest
              ? moodLabel(latest.mood)
              : latest === null
                ? tr('familyWatches.noMoodYet')
                : ' '}
          </Text>
          {latest ? <Text style={styles.sub}>{moodAgo(latest.occurred_at)}</Text> : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {action('heart', tr('familyWatches.signal'), '#E0567B', '#FDE8EE', onSignal)}
        {action('chatbubble-ellipses', tr('familyWatches.chat'), '#6953CA', '#F1EEFB', onChat)}
        {action('timer', tr('familyWatches.screenBreak'), '#2E9A6B', '#E4F6EA', onScreenBreak)}
        {FEATURE_FLAGS.childLocationTracking
          ? action('location', tr('familyWatches.location'), '#5B8DEF', '#EAF1FF', onLocation)
          : null}
      </View>
    </View>
  );
}
