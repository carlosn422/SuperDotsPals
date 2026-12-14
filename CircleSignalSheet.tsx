import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  SELECTABLE_LITTLE_SIGNALS,
  SignalId,
  isPlusSignal,
  isToday,
  signalById,
} from './LittleSignalsData';
import { usePlus } from './PlusStore';
import { PlusPaywallSheet } from './PlusPaywall';
import { familyFriend, useCircle } from './CircleStore';
import { CT, EmptyState, cs, useReduceMotion, SheetGrabber } from './CircleComponents';
import { PersonAvatar, firstName, latestMood, personName } from './CircleConversations';
import { MOOD_TINTS, moodLabel } from './LittleSignalsData';
import SuperdotMascot from './SuperdotMascot';
import { SignalCTA, holdCelebrations, recordKindness, POINTS } from './KindnessRewards';
import CircleMessageSheet from './CircleMessageSheet';
import { t as tr } from './i18n';

const TILES = ['#FFE9EE', '#E4F6EA', '#F1EAFF', '#FFF6D6', '#E5F1FF', '#FFEEDD'];

// Little Signal picker: choose friends (circles) or whole groups, then a signal. Used as a sheet and as the 'send' page.
// `locked` hides the Friends/Groups picker when the recipient is already chosen (a family watch).
export function SignalPicker({
  initial = [],
  locked,
  onSent,
  onInvite,
  fill = false,
}: {
  initial?: string[];
  locked?: boolean;
  fill?: boolean;
  onSent: (signal: SignalId, friendIds: string[], skipped: string[]) => void;
  onInvite?: () => void;
}) {
  const store = useCircle();
  const { isPlus, showPaywall } = usePlus();
  const [tab, setTab] = useState<'friends' | 'groups'>('friends');
  const [people, setPeople] = useState<string[]>(initial);
  const [groups, setGroups] = useState<string[]>([]);
  const [sig, setSig] = useState<SignalId | null>(null);
  const [compose, setCompose] = useState(false);
  const submitted = useRef(false);
  // Friends, plus family watches I own.
  const recipients = [
    ...store.friends,
    ...Object.keys(store.familyNames || {})
      .filter((id) => store.familyNames[id].mine && !store.friends.some((f) => f.id === id))
      .map((id) => familyFriend(store, id)!),
  ];
  const friendIds = new Set(recipients.map((f) => f.id));
  const to = Array.from(
    new Set([
      ...people,
      ...store.groups.filter((g) => groups.includes(g.id)).flatMap((g) => g.memberIds),
    ])
  ).filter((id) => friendIds.has(id));
  const sentToday = store.sentSignals
    .filter((s) => isToday(s.at))
    .reduce((n, s) => n + s.friendIds.length, 0);
  const hourAgo = Date.now() - 3600e3;
  const atHourlyLimit = (id: string) =>
    store.sentSignals.filter((s) => Date.parse(s.at) > hourAgo && s.friendIds.includes(id))
      .length >= 3;
  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  if (!recipients.length)
    return (
      <EmptyState
        title={tr('circleSignalSheet.emptyTitle')}
        detail={tr('circleSignalSheet.emptyDetail')}
        action={onInvite ? tr('circleSignalSheet.inviteFriends') : undefined}
        onAction={onInvite}
      />
    );
  // Friends at the hourly limit are skipped (the server skips them too); everyone else still gets the signal.
  const limited = to.filter(atHourlyLimit);
  const ready = to.filter((id) => !atHourlyLimit(id));
  const first = (id: string) =>
    firstName(personName(store, id).name) || tr('circleSignalSheet.aFriend');
  const limitNote = ready.length
    ? tr('circleSignalSheet.partialLimitNote')
    : tr('circleSignalSheet.fullLimitNote');
  const send = async (message?: string): Promise<boolean> => {
    if (submitted.current || !sig || !ready.length || sentToday >= 20) return false;
    submitted.current = true;
    try {
      const n = await store.sendSignal(ready, sig, message);
      if (!n) return false;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      recordKindness('signal', { signal: sig });
      setCompose(false);
      onSent(sig, ready, limited);
      return true;
    } finally {
      submitted.current = false;
    }
  };
  const seg = (k: 'friends' | 'groups', label: string, icon: any) => {
    const on = tab === k;
    return (
      <TouchableOpacity
        key={k}
        onPress={() => setTab(k)}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 7,
          paddingVertical: 9,
          borderRadius: 20,
          backgroundColor: on ? CT.primary : 'transparent',
        }}
      >
        <Ionicons name={icon} size={17} color={on ? '#fff' : CT.ink} />
        <Text style={{ fontSize: 14, fontWeight: '800', color: on ? '#fff' : CT.ink }}>
          {label}
        </Text>
      </TouchableOpacity>
    );
  };
  const choices = (
    <View style={{ gap: 14 }}>
      {locked ? null : (
        <>
          <View
            accessibilityRole="tablist"
            style={{
              flexDirection: 'row',
              backgroundColor: '#fff',
              borderRadius: 24,
              padding: 4,
              gap: 4,
              borderWidth: 1,
              borderColor: CT.line,
            }}
          >
            {seg('friends', tr('circleSignalSheet.tabFriends'), 'person-outline')}
            {seg('groups', tr('circleSignalSheet.tabGroups'), 'people-outline')}
          </View>
          {tab === 'friends' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: 2 }}>
              {recipients.map((f) => {
                const on = people.includes(f.id);
                return (
                  <TouchableOpacity
                    key={f.id}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setPeople((p) => toggle(p, f.id));
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={f.name}
                    style={{ width: 72, alignItems: 'center', gap: 5 }}
                  >
                    <View
                      style={{
                        borderRadius: 34,
                        borderWidth: 3,
                        borderColor: on ? CT.primary : 'transparent',
                        padding: 2,
                      }}
                    >
                      <PersonAvatar store={store} id={f.id} size={56} />
                    </View>
                    {on ? (
                      <View
                        style={{
                          position: 'absolute',
                          top: 0,
                          right: 6,
                          width: 22,
                          height: 22,
                          borderRadius: 11,
                          backgroundColor: CT.primary,
                          borderWidth: 2,
                          borderColor: '#fff',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Ionicons name="checkmark" size={13} color="#fff" />
                      </View>
                    ) : null}
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 12,
                        fontWeight: on ? '900' : '700',
                        color: CT.ink,
                        maxWidth: 72,
                      }}
                    >
                      {firstName(personName(store, f.id).name)}
                    </Text>
                    {atHourlyLimit(f.id) ? (
                      <Text
                        style={{ fontSize: 11, fontWeight: '700', color: CT.muted, marginTop: -3 }}
                      >
                        {tr('circleSignalSheet.hourlyLimitReached')}
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <View style={[cs.card, { paddingVertical: 2, paddingHorizontal: 12 }]}>
              {store.groups.map((g, i) => {
                const on = groups.includes(g.id);
                const n = g.memberIds.filter((id) => friendIds.has(id)).length;
                return (
                  <TouchableOpacity
                    key={g.id}
                    disabled={!n}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setGroups((x) => toggle(x, g.id));
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: !n }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingVertical: 12,
                      opacity: n ? 1 : 0.45,
                      borderBottomWidth: i === store.groups.length - 1 ? 0 : 1,
                      borderBottomColor: CT.line,
                    }}
                  >
                    <View
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 20,
                        backgroundColor: g.color + '22',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Ionicons name={g.icon as any} size={20} color={g.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={cs.rowTitle}>{g.name}</Text>
                      <Text style={cs.rowSub}>
                        {n === 1
                          ? tr('circleSignalSheet.friendCountSingle')
                          : tr('circleSignalSheet.friendCountPlural', { count: n })}
                      </Text>
                    </View>
                    <Ionicons
                      name={on ? 'checkmark-circle' : 'ellipse-outline'}
                      size={24}
                      color={on ? CT.primary : CT.muted}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </>
      )}
      {to.length === 1 ? (
        (() => {
          const m = latestMood(store, to[0]);
          const n = first(to[0]);
          const tint = m ? MOOD_TINTS[m.mood] : { color: '#E76B8A', tint: '#FFF1F4' };
          return (
            <View
              accessible
              accessibilityLabel={
                m
                  ? tr('circleSignalSheet.brightenA11yWithMood', {
                      name: n,
                      mood: moodLabel(m.mood),
                    })
                  : tr('circleSignalSheet.brightenA11y', { name: n })
              }
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                backgroundColor: tint.tint,
                borderRadius: 24,
                padding: 14,
                borderWidth: 2,
                borderColor: tint.color + '33',
              }}
            >
              <View
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: 36,
                  backgroundColor: '#fff',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 3,
                  borderColor: tint.color,
                }}
              >
                {m ? (
                  <SuperdotMascot id={m.mood} size={64} preview />
                ) : (
                  <PersonAvatar store={store} id={to[0]} size={60} />
                )}
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ fontSize: 20, fontWeight: '900', color: CT.ink }}>
                  {tr('circleSignalSheet.brightenTitle', { name: n })}
                </Text>
                {m ? (
                  <Text style={{ fontSize: 14, fontWeight: '700', color: CT.ink }}>
                    {tr('circleSignalSheet.isFeeling', { name: n })}{' '}
                    <Text style={{ fontWeight: '900', color: tint.color }}>
                      {moodLabel(m.mood)}
                    </Text>
                  </Text>
                ) : null}
                <Text style={{ fontSize: 12, fontWeight: '700', color: CT.muted }}>
                  Pick something to send. {n} gets a gentle nudge.
                </Text>
              </View>
            </View>
          );
        })()
      ) : (
        <Text style={{ fontSize: 16, fontWeight: '900', color: CT.ink, marginTop: 2 }}>
          {tr('circleSignalSheet.pickSignal')}
        </Text>
      )}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          rowGap: 10,
        }}
      >
        {SELECTABLE_LITTLE_SIGNALS.map((s, i) => {
          const on = sig === s.id,
            locked = !isPlus && isPlusSignal(s.id);
          return (
            <TouchableOpacity
              key={s.id}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                locked
                  ? showPaywall('circles')
                  : (setSig(s.id), ready.length > 0 && sentToday < 20 && setCompose(true));
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={
                locked ? tr('circleSignalSheet.signalPlusLabel', { label: s.label }) : s.label
              }
              style={{ width: '31.5%', alignItems: 'center', gap: 6, paddingVertical: 4 }}
            >
              <View
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: 34,
                  backgroundColor: TILES[i % TILES.length],
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 3,
                  borderColor: on ? '#FF7A9A' : 'transparent',
                  transform: [{ scale: on ? 1.06 : 1 }],
                }}
              >
                <Text style={{ fontSize: 32, opacity: locked ? 0.45 : 1 }}>{s.emoji}</Text>
                {locked ? (
                  <View
                    style={{
                      position: 'absolute',
                      right: -2,
                      bottom: -2,
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: '#fff',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="lock-closed" size={12} color={CT.primary} />
                  </View>
                ) : null}
                {on ? (
                  <View
                    style={{
                      position: 'absolute',
                      right: -3,
                      bottom: -3,
                      width: 24,
                      height: 24,
                      borderRadius: 12,
                      backgroundColor: '#FF7A9A',
                      borderWidth: 2,
                      borderColor: '#fff',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="checkmark" size={14} color="#fff" />
                  </View>
                ) : null}
              </View>
              <Text
                numberOfLines={2}
                style={{
                  fontWeight: '800',
                  fontSize: 12,
                  textAlign: 'center',
                  color: locked ? CT.muted : CT.ink,
                }}
              >
                {s.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {sentToday >= 20 ? (
        <Text style={[cs.muted, { textAlign: 'center' }]}>
          {tr('circleSignalSheet.dailyLimitReached')}
        </Text>
      ) : null}
      {limited.length ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            backgroundColor: '#FFF6E5',
            borderRadius: 14,
            padding: 12,
            borderWidth: 1,
            borderColor: '#F3D9A4',
          }}
        >
          <Ionicons name="time-outline" size={20} color="#9A6A00" />
          <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: '#6B4A00' }}>
            {limitNote}
          </Text>
        </View>
      ) : null}
    </View>
  );
  const footer = (
    <SignalCTA
      label={
        !to.length
          ? tr('circleSignalSheet.chooseRecipients')
          : !ready.length
            ? tr('circleSignalSheet.tryAgainLater')
            : !sig
              ? tr('circleSignalSheet.pickSignal')
              : ready.length > 1
                ? tr('circleSignalSheet.sendToFriends', { count: ready.length })
                : tr('circleSignalSheet.sendToOne', { name: first(ready[0]) })
      }
      points={sig && ready.length ? POINTS.signal : undefined}
      disabled={!ready.length || !sig || sentToday >= 20}
      onPress={() => setCompose(true)}
    />
  );
  const choice =
    compose && sig
      ? {
          emoji: signalById(sig).emoji,
          label: signalById(sig).label,
          mood: ready.length === 1 ? latestMood(store, ready[0])?.mood : undefined,
        }
      : null;
  const composer = (
    <CircleMessageSheet
      choice={choice}
      allowText={
        to.length === 1 &&
        ready.length === 1 &&
        store.friends.some((f) => f.id === ready[0]) &&
        !familyFriend(store, ready[0])
      }
      onClose={() => setCompose(false)}
      onSend={send}
    />
  );
  return fill ? (
    <View style={{ flex: 1 }}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 18 }}
        keyboardShouldPersistTaps="handled"
      >
        {choices}
      </ScrollView>
      <View
        style={{
          backgroundColor: '#F4FAF6',
          paddingHorizontal: 18,
          paddingTop: 10,
          paddingBottom: 18,
          borderTopWidth: 1,
          borderTopColor: CT.line,
          gap: 8,
        }}
      >
        {sig ? (
          <Text style={{ fontSize: 14, fontWeight: '700', color: CT.ink, textAlign: 'center' }}>
            {signalById(sig).emoji} {signalById(sig).label}
          </Text>
        ) : null}
        {footer}
      </View>
      {composer}
    </View>
  ) : (
    <View style={{ gap: 14 }}>
      {choices}
      {footer}
      {composer}
    </View>
  );
}

// Bottom sheet. After sending, the signal floats up in a bubble (like it lands on their watch), then the sheet closes.
export function SentBubble({
  signal,
  skipped,
  onDone,
}: {
  signal: SignalId;
  skipped: string[];
  onDone: () => void;
}) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  const s = signalById(signal);
  useEffect(() => {
    const anim = reduce
      ? Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: 200, useNativeDriver: true }),
          Animated.delay(skipped.length ? 1700 : 900),
        ])
      : Animated.sequence([
          Animated.spring(v, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }),
          Animated.delay(skipped.length ? 1300 : 550),
          Animated.timing(v, {
            toValue: 2,
            duration: 550,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
        ]);
    anim.start(() => onDone());
    return () => anim.stop();
  }, []);
  const scale = v.interpolate({ inputRange: [0, 1, 2], outputRange: [reduce ? 1 : 0.4, 1, 0.9] });
  const y = v.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [reduce ? 0 : 80, 0, reduce ? 0 : -260],
  });
  const op = v.interpolate({
    inputRange: [0, 0.3, 1, 1.7, 2],
    outputRange: [0, 1, 1, 1, reduce ? 1 : 0],
  });
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(244,250,246,.82)',
        },
      ]}
    >
      <Animated.View
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={
          skipped.length
            ? tr('circleSignalSheet.sentStatusWithSkipped', { label: s.label })
            : tr('circleSignalSheet.sentStatusSuccess', { label: s.label })
        }
        style={{
          opacity: op,
          transform: [{ translateY: y }, { scale }],
          alignItems: 'center',
          gap: 8,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            backgroundColor: '#fff',
            borderRadius: 28,
            borderBottomLeftRadius: 8,
            paddingHorizontal: 18,
            paddingVertical: 14,
            shadowColor: '#1D2B33',
            shadowOpacity: 0.15,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
          }}
        >
          <Text style={{ fontSize: 44 }}>{s.emoji}</Text>
          <Text style={{ fontSize: 17, fontWeight: '900', color: CT.ink }}>{s.label}</Text>
        </View>
        <Text style={{ fontSize: 13, fontWeight: '800', color: CT.primary }}>
          {tr('circleSignalSheet.sentStatus')}
        </Text>
        {skipped.length ? (
          <Text
            style={{
              fontSize: 13,
              fontWeight: '700',
              color: '#6B4A00',
              textAlign: 'center',
              maxWidth: 260,
            }}
          >
            {tr('circleSignalSheet.someFriendsSkipped')}
          </Text>
        ) : null}
      </Animated.View>
    </View>
  );
}

export default function CircleSignalSheet({
  visible,
  initial,
  onClose,
  onInvite,
}: {
  visible: boolean;
  initial?: string[];
  onClose: () => void;
  onInvite?: () => void;
}) {
  const [sent, setSent] = useState<{ signal: SignalId; skipped: string[] } | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (visible) {
      setSent(null);
      setRound((r) => r + 1);
    }
  }, [visible]);
  useEffect(() => {
    if (!visible) return;
    holdCelebrations(true);
    return () => holdCelebrations(false);
  }, [visible]);
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, backgroundColor: '#F4FAF6' }}>
        <SheetGrabber />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 18,
            paddingTop: 16,
            paddingBottom: 8,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ flex: 1, fontSize: 22, fontWeight: '900', color: CT.ink }}
          >
            {tr('circleSignalSheet.sendLittleSignal')}
          </Text>
          <TouchableOpacity
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={tr('common.close')}
            hitSlop={10}
          >
            <Ionicons name="close" size={26} color={CT.ink} />
          </TouchableOpacity>
        </View>
        <SignalPicker
          fill
          key={round + '|' + (initial || []).join(',')}
          initial={initial}
          onSent={(signal, _ids, skipped) => setSent({ signal, skipped })}
          onInvite={
            onInvite
              ? () => {
                  onClose();
                  onInvite();
                }
              : undefined
          }
        />
        {sent ? <SentBubble signal={sent.signal} skipped={sent.skipped} onDone={onClose} /> : null}
      </View>
      {visible ? <PlusPaywallSheet nested /> : null}
    </Modal>
  );
}
