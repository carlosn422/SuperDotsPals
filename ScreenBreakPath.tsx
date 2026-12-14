import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import SwipeSheet from './SwipeSheet';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { APP_THEME as T } from './MoodMascot';
import { useReduceMotion } from './CircleComponents';
import type { DeviceOption } from './FamilyDevices';
import { t as tr, locale } from './i18n';

const APPS = [
  '#FF6B6B',
  '#FFC24B',
  '#34B37E',
  '#3E86D6',
  '#8A5BE0',
  '#FF8FB1',
  '#2FC4D6',
  '#FF9F43',
];
// A small iPad or iPhone: dark frame, colorful screen of app icons.
export function DeviceArt({ tablet, height = 40 }: { tablet?: boolean; height?: number }) {
  const [W, H, r, sx, sy, sw, sh, cols, rows, sz, gx, gy] = tablet
    ? [62, 82, 7, 3.2, 3.2, 55.6, 75.6, 5, 6, 6.6, 10.4, 10.2]
    : [40, 80, 9, 2.5, 2.5, 35, 75, 4, 5, 5.6, 7.6, 9.5];
  const x0 = sx + (sw - (cols - 1) * gx - sz) / 2,
    y0 = sy + (tablet ? 7 : 12),
    dy = sy + sh - 10.5,
    id = tablet ? 'padScreen' : 'phoneScreen';
  const icons: React.ReactNode[] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++)
      icons.push(
        <Rect
          key={j + '-' + i}
          x={x0 + i * gx}
          y={y0 + j * gy}
          width={sz}
          height={sz}
          rx={sz * 0.28}
          fill={APPS[(i + j * 3) % 8]}
        />
      );
  return (
    <Svg width={(height * W) / H} height={height} viewBox={`0 0 ${W} ${H}`}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#9BE1FF" />
          <Stop offset="1" stopColor="#B7A2FF" />
        </LinearGradient>
      </Defs>
      <Rect width={W} height={H} rx={r} fill="#1D2B33" />
      <Rect x={sx} y={sy} width={sw} height={sh} rx={r - 2.2} fill={`url(#${id})`} />
      {icons}
      <Rect x={sx + 2.5} y={dy} width={sw - 5} height={8.5} rx={3.5} fill="rgba(255,255,255,.4)" />
      {Array.from({ length: cols }, (_, i) => (
        <Rect
          key={'d' + i}
          x={x0 + i * gx}
          y={dy + 1.4}
          width={sz}
          height={sz}
          rx={sz * 0.28}
          fill={APPS[(i + 5) % 8]}
        />
      ))}
      {tablet ? (
        <Circle cx={W / 2} cy={1.7} r={0.9} fill="#55606A" />
      ) : (
        <Rect x={W / 2 - 6} y={5} width={12} height={3.6} rx={1.8} fill="#0B0F12" />
      )}
    </Svg>
  );
}

// A small Apple Watch: band, dark case and a colorful face.
export function WatchArt({ height = 36 }: { height?: number }) {
  return (
    <Svg width={(height * 30) / 44} height={height} viewBox="0 0 30 44">
      <Defs>
        <LinearGradient id="watchFace" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#9BE1FF" />
          <Stop offset="1" stopColor="#B7A2FF" />
        </LinearGradient>
      </Defs>
      <Rect x={7} y={0} width={16} height={44} rx={5} fill="#B79CF2" />
      <Rect x={1} y={8} width={28} height={28} rx={8} fill="#1D2B33" />
      <Rect x={29} y={16} width={2} height={6} rx={1} fill="#55606A" />
      <Rect x={3.5} y={10.5} width={23} height={23} rx={6} fill="url(#watchFace)" />
      <Circle cx={10} cy={17} r={3} fill="#FF6B6B" />
      <Circle cx={20} cy={17} r={3} fill="#FFC24B" />
      <Circle cx={10} cy={27} r={3} fill="#34B37E" />
      <Circle cx={20} cy={27} r={3} fill="#3E86D6" />
      <Circle cx={15} cy={22} r={2.6} fill="#fff" />
    </Svg>
  );
}

const fmt = (m: number) =>
  m < 60
    ? tr('screenBreakPath.minShort', { m })
    : m % 60
      ? tr('screenBreakPath.hrMinShort', { h: Math.floor(m / 60), m: m % 60 })
      : tr('screenBreakPath.hrShort', { h: Math.floor(m / 60) });
const AV = ['#8A5BE0', '#3E86D6', '#E76B8A', '#C99A12'];
function Initial({ name, i, size = 46 }: { name: string; i: number; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: AV[i % AV.length],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#fff', fontWeight: '900', fontSize: size * 0.44 }}>
        {name.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

function PathStop({
  color,
  tint,
  label,
  value,
  onPress,
  a11y,
  children,
}: {
  color: string;
  tint: string;
  label: string;
  value: string;
  onPress: () => void;
  a11y: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ alignItems: 'center', width: 170 }}>
      <TouchableOpacity
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={a11y}
        accessibilityHint={tr('screenBreakPath.a11yHintChange')}
        activeOpacity={0.85}
        style={{
          width: 78,
          height: 78,
          borderRadius: 39,
          borderWidth: 4,
          borderColor: color,
          backgroundColor: tint,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: color,
          shadowOpacity: 0.6,
          shadowRadius: 0,
          shadowOffset: { width: 0, height: 5 },
        }}
      >
        {children}
        <View
          style={{
            position: 'absolute',
            right: -6,
            top: -6,
            width: 26,
            height: 26,
            borderRadius: 13,
            backgroundColor: T.primary,
            borderWidth: 2,
            borderColor: '#fff',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="checkmark" size={15} color="#fff" />
        </View>
      </TouchableOpacity>
      <Text style={{ fontSize: 13, fontWeight: '800', color: T.ink, marginTop: 8 }}>{label}</Text>
      <View
        style={{
          backgroundColor: '#fff',
          borderRadius: 14,
          paddingHorizontal: 12,
          paddingVertical: 5,
          marginTop: 5,
          shadowColor: '#DCE8E1',
          shadowOpacity: 1,
          shadowRadius: 0,
          shadowOffset: { width: 0, height: 3 },
        }}
      >
        <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '900', color: T.ink }}>
          {value}
        </Text>
      </View>
      <Text style={{ fontSize: 11, fontWeight: '700', color: T.primary, marginTop: 3 }}>
        {tr('screenBreakPath.tapToChange')}
      </Text>
    </View>
  );
}

function PathSheet({
  visible,
  title,
  sub,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  sub: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(29,43,51,0.35)' }}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={tr('common.close')}
        />
        <SwipeSheet onClose={onClose} style={{ maxHeight: '85%' }}>
          <View
            style={{
              backgroundColor: '#fff',
              borderTopLeftRadius: 30,
              borderTopRightRadius: 30,
              paddingHorizontal: 18,
              paddingTop: 10,
              paddingBottom: 34,
              maxHeight: '85%',
              flexShrink: 1,
            }}
          >
            <View
              style={{
                width: 44,
                height: 5,
                borderRadius: 3,
                backgroundColor: '#D5DDD9',
                alignSelf: 'center',
                marginBottom: 12,
              }}
            />
            <Text
              accessibilityRole="header"
              style={{ fontSize: 21, fontWeight: '900', color: T.ink, textAlign: 'center' }}
            >
              {title}
            </Text>
            <Text
              style={{
                fontSize: 13,
                fontWeight: '700',
                color: T.muted,
                textAlign: 'center',
                marginTop: 4,
                marginBottom: 14,
              }}
            >
              {sub}
            </Text>
            <ScrollView
              bounces={false}
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ paddingHorizontal: 3, paddingTop: 4, paddingBottom: 10 }}
            >
              {children}
            </ScrollView>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              style={{
                marginTop: 16,
                height: 54,
                borderRadius: 18,
                backgroundColor: T.primary,
                alignItems: 'center',
                justifyContent: 'center',
                shadowColor: '#1F7E5A',
                shadowOpacity: 1,
                shadowRadius: 0,
                shadowOffset: { width: 0, height: 5 },
              }}
            >
              <Text style={{ color: '#fff', fontSize: 17, fontWeight: '900' }}>
                {tr('common.done')}
              </Text>
            </TouchableOpacity>
          </View>
        </SwipeSheet>
      </View>
    </Modal>
  );
}

function Card({
  on,
  disabled,
  onPress,
  a11y,
  children,
  color = '#3E86D6',
  soft = '#E5F1FF',
}: {
  on: boolean;
  disabled?: boolean;
  onPress: () => void;
  a11y: string;
  children: React.ReactNode;
  color?: string;
  soft?: string;
}) {
  const cw = (useWindowDimensions().width - 36 - 6 - 12) / 2;
  return (
    <TouchableOpacity
      disabled={disabled}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected: on, disabled: !!disabled }}
      accessibilityLabel={a11y}
      style={{
        width: cw,
        minHeight: 132,
        alignItems: 'center',
        gap: 6,
        paddingTop: 14,
        paddingBottom: 10,
        paddingHorizontal: 6,
        borderRadius: 20,
        borderWidth: 3,
        borderColor: on ? color : 'transparent',
        backgroundColor: on ? soft : '#F4FAF6',
        opacity: disabled ? 0.5 : 1,
        shadowColor: on ? color : '#DCE8E1',
        shadowOpacity: 1,
        shadowRadius: 0,
        shadowOffset: { width: 0, height: 4 },
      }}
    >
      {children}
      {on ? (
        <View
          style={{
            position: 'absolute',
            right: 8,
            top: 8,
            width: 24,
            height: 24,
            borderRadius: 12,
            backgroundColor: color,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="checkmark" size={14} color="#fff" />
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

const ROW = 150,
  LANES = [0.28, 0.72, 0.3];
// Screen-break setup as 3 stops on a winding road: who, how long and which device. Each stop opens a slide-up sheet.
export function SetupPath({
  members,
  childId,
  onChild,
  busyChild,
  minutes,
  onMinutes,
  ring,
  devices,
  deviceId,
  onDevice,
}: {
  members: { id: string; name: string }[];
  childId: string;
  onChild?: (id: string) => void;
  busyChild: (id: string) => string | undefined;
  minutes: number;
  onMinutes: (n: number) => void;
  ring: React.ReactNode;
  devices: DeviceOption[];
  deviceId: string;
  onDevice: (id: string) => void;
}) {
  const [w, setW] = useState(0);
  const [open, setOpen] = useState<'who' | 'time' | 'device' | null>(null);
  const reduce = useReduceMotion();
  const sway = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(
      Animated.timing(sway, {
        toValue: 1,
        duration: 2400,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      })
    );
    a.start();
    return () => a.stop();
  }, [reduce]);
  const ci = Math.max(
      0,
      members.findIndex((m) => m.id === childId)
    ),
    child = members[ci];
  const dev = devices.find((d) => d.id === deviceId) || devices[0];
  const pts = LANES.map((x, i) => [w * x, i * ROW + 39]);
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i],
      [x2, y2] = pts[i + 1],
      mx = (x1 + x2) / 2 + (i % 2 ? -1 : 1) * 60,
      my = (y1 + y2) / 2;
    d += ` Q${x1} ${(y1 + my) / 2} ${mx} ${my} T${x2} ${y2}`;
  }
  const pos = (i: number) => ({
    position: 'absolute' as const,
    top: i * ROW,
    left: Math.max(0, Math.min(w - 170, w * LANES[i] - 85)),
  });
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: ROW * 2 + 150 }}>
      {w ? (
        <Svg width={w} height={ROW * 2 + 80} style={StyleSheet.absoluteFill}>
          <Path d={d} stroke="#DCEAE2" strokeWidth={18} strokeLinecap="round" fill="none" />
          <Path
            d={d}
            stroke="#fff"
            strokeWidth={3.5}
            strokeDasharray="2 12"
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      ) : null}
      {w ? (
        <>
          <View style={pos(0)}>
            <PathStop
              color="#8A5BE0"
              tint="#F1EAFF"
              label={tr('screenBreakPath.whoLabel')}
              value={child?.name || tr('screenBreakPath.choose')}
              a11y={tr('screenBreakPath.whoA11y', {
                name: child?.name || tr('screenBreakPath.noOneYet'),
              })}
              onPress={() => setOpen('who')}
            >
              <Initial name={child?.name || '?'} i={ci} size={54} />
            </PathStop>
          </View>
          <View style={pos(1)}>
            <PathStop
              color="#2FA67A"
              tint="#5FD3A0"
              label={tr('screenBreakPath.howLongLabel')}
              value={fmt(minutes)}
              a11y={tr('screenBreakPath.howLongA11y', { time: fmt(minutes) })}
              onPress={() => setOpen('time')}
            >
              <Text
                style={{
                  fontSize: minutes >= 100 ? 22 : 26,
                  fontWeight: '900',
                  color: '#fff',
                  lineHeight: 28,
                }}
              >
                {minutes >= 60 && minutes % 60 === 0 ? minutes / 60 : minutes}
              </Text>
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>
                {minutes >= 60 && minutes % 60 === 0 ? (minutes === 60 ? 'hour' : 'hours') : 'min'}
              </Text>
            </PathStop>
          </View>
          <View style={pos(2)}>
            <PathStop
              color="#3E86D6"
              tint="#E5F1FF"
              label={tr('screenBreakPath.whichDeviceLabel')}
              value={dev?.name || tr('screenBreakPath.thisIPhone')}
              a11y={tr('screenBreakPath.whichDeviceA11y', {
                device: dev?.name || tr('screenBreakPath.thisIPhone'),
              })}
              onPress={() => setOpen('device')}
            >
              <DeviceArt tablet={dev?.tablet} height={44} />
            </PathStop>
          </View>
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              right: 6,
              top: ROW * 2 + 20,
              transform: [
                {
                  translateY: sway.interpolate({
                    inputRange: [0, 0.5, 1],
                    outputRange: [0, -6, 0],
                  }),
                },
              ],
            }}
          >
            <View
              style={{
                backgroundColor: '#fff',
                borderRadius: 16,
                paddingHorizontal: 12,
                paddingVertical: 8,
                shadowColor: '#000',
                shadowOpacity: 0.08,
                shadowRadius: 10,
                shadowOffset: { width: 0, height: 4 },
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: '800', color: T.ink }}>
                Ready, {child?.name || 'friend'}? 🎉
              </Text>
            </View>
          </Animated.View>
        </>
      ) : null}
      <PathSheet
        visible={open === 'who'}
        title={tr('screenBreakPath.whoTakingBreak')}
        sub={tr('screenBreakPath.eachPersonOneTimer')}
        onClose={() => setOpen(null)}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {members.map((m, i) => {
            const busy = m.id !== childId ? busyChild(m.id) : undefined;
            return (
              <Card
                key={m.id}
                on={m.id === childId}
                disabled={!!busy || !onChild}
                color="#8A5BE0"
                soft="#F1EAFF"
                a11y={m.name + (busy ? ', ' + busy : '')}
                onPress={() => {
                  onChild?.(m.id);
                  setOpen(null);
                }}
              >
                <Initial name={m.name} i={i} size={56} />
                <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '900', color: T.ink }}>
                  {m.name}
                </Text>
                <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '700', color: T.muted }}>
                  {busy ||
                    (m.id === childId
                      ? tr('screenBreakPath.selected')
                      : tr('screenBreakPath.ready'))}
                </Text>
              </Card>
            );
          })}
        </View>
      </PathSheet>
      <PathSheet
        visible={open === 'time'}
        title={
          child?.name
            ? tr('screenBreakPath.howLongNamed', { name: child.name })
            : tr('screenBreakPath.howLongGeneric')
        }
        sub={tr('screenBreakPath.lessTimeBetterMedal')}
        onClose={() => setOpen(null)}
      >
        {ring}
      </PathSheet>
      <PathSheet
        visible={open === 'device'}
        title={
          child?.name
            ? tr('screenBreakPath.whichDeviceNamed', { name: child.name })
            : tr('screenBreakPath.whichDeviceGeneric')
        }
        sub={tr('screenBreakPath.oneTimerPerDevice')}
        onClose={() => setOpen(null)}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {devices.map((o) => (
            <Card
              key={o.id}
              on={o.id === dev?.id}
              disabled={!!o.busy}
              a11y={
                o.name +
                (o.busy
                  ? tr('screenBreakPath.deviceInUseBy', { user: o.busy })
                  : o.note
                    ? ', ' + o.note
                    : '')
              }
              onPress={() => {
                onDevice(o.id);
                setOpen(null);
              }}
            >
              <DeviceArt tablet={o.tablet} height={64} />
              <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '900', color: T.ink }}>
                {o.name}
              </Text>
              <Text
                numberOfLines={1}
                style={{ fontSize: 11, fontWeight: '700', color: o.note ? '#C98A0B' : T.muted }}
              >
                {o.busy ? o.busy : o.note || tr('screenBreakPath.free')}
              </Text>
            </Card>
          ))}
        </View>
      </PathSheet>
    </View>
  );
}

type MedalTier = 'gold' | 'silver' | 'bronze';
type MedalRow = {
  id: string;
  family_device_id?: string | null;
  started_at: string;
  deadline_at: string;
  ended_at: string | null;
  granted_seconds: number;
  status: string;
};
const MEDALS = (): Record<
  MedalTier,
  { label: string; color: string; dark: string; light: string }
> => ({
  gold: {
    label: tr('screenBreakPath.medalGold'),
    color: '#F2B705',
    dark: '#B07D00',
    light: '#FFF3A6',
  },
  silver: {
    label: tr('screenBreakPath.medalSilver'),
    color: '#A9B4BF',
    dark: '#7F8B96',
    light: '#FFFFFF',
  },
  bronze: {
    label: tr('screenBreakPath.medalBronze'),
    color: '#C9824E',
    dark: '#94552A',
    light: '#FFD2A8',
  },
});
// Gold: used half the limit or less. Silver: stopped before the limit. Bronze: stopped right at the limit.
export function medalFor(r: MedalRow): { tier: MedalTier; used: number } | null {
  if (r.status === 'active') return null;
  const start = Date.parse(r.started_at),
    deadline = Date.parse(r.deadline_at),
    end = Math.min(r.ended_at ? Date.parse(r.ended_at) : deadline, deadline);
  const used = Math.max(0, (end - start) / 1000);
  if (used < 60 || !r.granted_seconds) return null;
  const frac = used / r.granted_seconds;
  return { tier: frac <= 0.5 ? 'gold' : frac < 0.97 ? 'silver' : 'bronze', used };
}
const dayKey = (d: Date) => d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
const mins = (s: number) => fmt(Math.max(1, Math.round(s / 60)));
const STAR =
  'M20 10.5 22.7 16.6 29.3 17.1 24.3 21.4 25.8 27.9 20 24.4 14.2 27.9 15.7 21.4 10.7 17.1 17.3 16.6Z';
// Round coin with a rim and a star, drawn darker underneath for a 3D edge.
function Medal({ tier, size = 28 }: { tier: MedalTier; size?: number }) {
  const m = MEDALS()[tier],
    id = 'coin-' + tier;
  return (
    <Svg width={size} height={(size * 43) / 40} viewBox="0 0 40 43">
      <Defs>
        <RadialGradient id={id} cx="40%" cy="35%" r="70%">
          <Stop offset="0" stopColor={m.light} />
          <Stop offset=".6" stopColor={m.color} />
          <Stop offset="1" stopColor={m.dark} />
        </RadialGradient>
      </Defs>
      <Circle cx="20" cy="23" r="18.5" fill={m.dark} />
      <Circle cx="20" cy="20" r="18.5" fill={`url(#${id})`} stroke="#fff" strokeWidth="1.5" />
      <Circle
        cx="20"
        cy="20"
        r="13.5"
        fill="none"
        stroke={m.dark}
        strokeWidth="2"
        strokeOpacity=".55"
      />
      <Path d={STAR} fill="#fff" stroke={m.dark} strokeWidth="1" strokeLinejoin="round" />
    </Svg>
  );
}

const CHEER = (): Record<MedalTier, string> => ({
  gold: tr('screenBreakPath.cheerGold'),
  silver: tr('screenBreakPath.cheerSilver'),
  bronze: tr('screenBreakPath.cheerBronze'),
});
function Line({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 9,
        borderTopWidth: 1,
        borderTopColor: '#EEF3F0',
      }}
    >
      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: 10,
          backgroundColor: '#EAF7F0',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={16} color={T.primary} />
      </View>
      <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: T.muted }}>{label}</Text>
      <Text style={{ fontSize: 14, fontWeight: '900', color: T.ink }}>{value}</Text>
    </View>
  );
}
// Centered card with the details of one finished break.
function BreakDetail({
  item,
  name,
  dev,
  tablet,
  onClose,
}: {
  item: { r: MedalRow; m: { tier: MedalTier; used: number } } | null;
  name: string;
  dev: string;
  tablet: boolean;
  onClose: () => void;
}) {
  const r = item?.r,
    m = item?.m,
    md = m ? MEDALS()[m.tier] : null;
  const clock = (t: number) =>
    new Date(t).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
  const start = r ? Date.parse(r.started_at) : 0,
    deadline = r ? Date.parse(r.deadline_at) : 0,
    end = r ? Math.min(r.ended_at ? Date.parse(r.ended_at) : deadline, deadline) : 0;
  const left = r && m ? Math.max(0, r.granted_seconds - m.used) : 0,
    early = left >= 60;
  const pct = r && m ? Math.min(1, m.used / r.granted_seconds) : 0;
  return (
    <Modal visible={!!item} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          backgroundColor: 'rgba(29,43,51,0.45)',
        }}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={tr('common.close')}
        />
        {r && m && md ? (
          <View
            style={{
              width: '100%',
              maxWidth: 380,
              backgroundColor: '#fff',
              borderRadius: 28,
              padding: 20,
              alignItems: 'center',
              shadowColor: '#000',
              shadowOpacity: 0.18,
              shadowRadius: 24,
              shadowOffset: { width: 0, height: 10 },
            }}
          >
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={tr('common.close')}
              hitSlop={12}
              style={{
                position: 'absolute',
                right: 14,
                top: 14,
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: '#F1F5F3',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="close" size={18} color={T.muted} />
            </TouchableOpacity>
            <View
              style={{
                width: 96,
                height: 96,
                borderRadius: 48,
                borderWidth: 5,
                borderColor: tablet ? '#3E86D6' : '#8A5BE0',
                backgroundColor: tablet ? '#E5F1FF' : '#F1EAFF',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <DeviceArt tablet={tablet} height={56} />
              <View style={{ position: 'absolute', right: -10, top: -10 }}>
                <Medal tier={m.tier} size={38} />
              </View>
            </View>
            <Text
              accessibilityRole="header"
              style={{ fontSize: 22, fontWeight: '900', color: md.dark, marginTop: 12 }}
            >
              {md.label} medal
            </Text>
            <Text
              style={{
                fontSize: 14,
                fontWeight: '700',
                color: T.ink,
                textAlign: 'center',
                marginTop: 2,
              }}
            >
              {CHEER()[m.tier]}
            </Text>
            <View style={{ alignSelf: 'stretch', marginTop: 16, gap: 6 }}>
              <View
                style={{
                  height: 14,
                  borderRadius: 7,
                  backgroundColor: '#EEF3F0',
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    width: `${Math.max(4, pct * 100)}%`,
                    height: '100%',
                    borderRadius: 7,
                    backgroundColor: md.color,
                  }}
                />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: T.ink }}>
                  Used {mins(m.used)}
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: T.muted }}>
                  Limit {mins(r.granted_seconds)}
                </Text>
              </View>
            </View>
            {early ? (
              <View
                style={{
                  alignSelf: 'stretch',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 12,
                  backgroundColor: '#FFF6DA',
                  borderRadius: 14,
                  padding: 10,
                }}
              >
                <Ionicons name="timer" size={20} color="#8A6300" />
                <Text style={{ flex: 1, fontSize: 13, fontWeight: '800', color: '#8A6300' }}>
                  {tr('screenBreakPath.savedScreenTime', { name, time: mins(left) })}
                </Text>
              </View>
            ) : null}
            <View style={{ alignSelf: 'stretch', marginTop: 12 }}>
              <Line
                icon={tablet ? 'tablet-portrait' : 'phone-portrait'}
                label={tr('screenBreakPath.deviceLabel')}
                value={dev}
              />
              <Line
                icon="calendar"
                label={tr('screenBreakPath.dayLabel')}
                value={new Date(start).toLocaleDateString(locale(), {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })}
              />
              <Line icon="play" label={tr('screenBreakPath.startedLabel')} value={clock(start)} />
              <Line
                icon="stop"
                label={early ? tr('screenBreakPath.endedEarly') : tr('screenBreakPath.timeRanOut')}
                value={clock(end)}
              />
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

export function BreakMedals({
  name,
  rows,
  deviceName,
  isTablet,
}: {
  name: string;
  rows: MedalRow[];
  deviceName: (id: string | null | undefined) => string;
  isTablet: (id: string | null | undefined) => boolean;
}) {
  const [w, setW] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const won = rows
    .map((r) => ({ r, m: medalFor(r) }))
    .filter((x): x is { r: MedalRow; m: { tier: MedalTier; used: number } } => !!x.m)
    .sort((a, b) => a.r.started_at.localeCompare(b.r.started_at));
  const days = new Set(won.map((x) => dayKey(new Date(x.r.started_at))));
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  const week = won.filter((x) => Date.now() - Date.parse(x.r.started_at) < 7 * 864e5);
  const count = (t: MedalTier) => week.filter((x) => x.m.tier === t).length;
  const recent = won.slice(-4);
  const STEP = 128,
    lanes = [0.28, 0.7];
  const pts = recent.map((_, i) => [w * lanes[i % 2], i * STEP + 35]);
  let path = pts.length ? `M${pts[0][0]} ${pts[0][1]}` : '';
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i],
      [x2, y2] = pts[i + 1],
      mx = (x1 + x2) / 2 + (i % 2 ? -1 : 1) * 50,
      my = (y1 + y2) / 2;
    path += ` Q${x1} ${(y1 + my) / 2} ${mx} ${my} T${x2} ${y2}`;
  }
  const clock = (iso: string) =>
    new Date(iso).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
  const sameDay = (iso: string) => dayKey(new Date(iso)) === dayKey(new Date());
  return (
    <View style={{ gap: 14 }}>
      <View
        accessible
        accessibilityLabel={
          (streak
            ? tr('screenBreakPath.streakA11y', { count: streak, name })
            : tr('screenBreakPath.noStreakYet')) +
          ' ' +
          tr('screenBreakPath.weekMedalsA11y', {
            gold: count('gold'),
            silver: count('silver'),
            bronze: count('bronze'),
          })
        }
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: '#8A5BE0',
          borderRadius: 20,
          padding: 14,
          shadowColor: '#6A3FC0',
          shadowOpacity: 1,
          shadowRadius: 0,
          shadowOffset: { width: 0, height: 5 },
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: '#fff', fontSize: 17, fontWeight: '900' }}>
            {streak
              ? tr('screenBreakPath.streakDays', { count: streak })
              : tr('screenBreakPath.startStreakToday')}
          </Text>
          <Text style={{ color: '#fff', opacity: 0.92, fontSize: 12, fontWeight: '700' }}>
            {streak
              ? tr('screenBreakPath.keepGoingName', { name })
              : tr('screenBreakPath.useLessThanLimit')}
          </Text>
        </View>
        <View
          style={{
            flexDirection: 'row',
            gap: 8,
            backgroundColor: 'rgba(255,255,255,.22)',
            borderRadius: 14,
            paddingHorizontal: 9,
            paddingVertical: 6,
          }}
        >
          {(['gold', 'silver', 'bronze'] as MedalTier[]).map((t) => (
            <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <Medal tier={t} size={20} />
              <Text style={{ color: '#fff', fontSize: 13, fontWeight: '900' }}>{count(t)}</Text>
            </View>
          ))}
        </View>
      </View>
      {recent.length ? (
        <View
          onLayout={(e) => setW(e.nativeEvent.layout.width)}
          style={{ height: (recent.length - 1) * STEP + 120 }}
        >
          {w && recent.length > 1 ? (
            <Svg width={w} height={(recent.length - 1) * STEP + 70} style={StyleSheet.absoluteFill}>
              <Path d={path} stroke="#DCEAE2" strokeWidth={16} strokeLinecap="round" fill="none" />
              <Path
                d={path}
                stroke="#fff"
                strokeWidth={3}
                strokeDasharray="2 11"
                strokeLinecap="round"
                fill="none"
              />
            </Svg>
          ) : null}
          {w
            ? recent.map(({ r, m }, i) => {
                const md = MEDALS()[m.tier],
                  tab = isTablet(r.family_device_id),
                  dev = deviceName(r.family_device_id);
                return (
                  <TouchableOpacity
                    key={r.id}
                    activeOpacity={0.8}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setOpen(r.id);
                    }}
                    accessibilityRole="button"
                    accessibilityHint={tr('screenBreakPath.showsDetails')}
                    accessibilityLabel={tr('screenBreakPath.breakA11ySummary', {
                      medal: md.label,
                      time: clock(r.started_at),
                      device: dev,
                      used: mins(m.used),
                      total: mins(r.granted_seconds),
                    })}
                    style={{
                      position: 'absolute',
                      top: i * STEP,
                      left: Math.max(0, Math.min(w - 180, w * lanes[i % 2] - 90)),
                      width: 180,
                      alignItems: 'center',
                    }}
                  >
                    <View
                      style={{
                        width: 70,
                        height: 70,
                        borderRadius: 35,
                        borderWidth: 4,
                        borderColor: tab ? '#3E86D6' : '#8A5BE0',
                        backgroundColor: tab ? '#E5F1FF' : '#F1EAFF',
                        alignItems: 'center',
                        justifyContent: 'center',
                        shadowColor: tab ? '#3E86D6' : '#8A5BE0',
                        shadowOpacity: 0.6,
                        shadowRadius: 0,
                        shadowOffset: { width: 0, height: 5 },
                      }}
                    >
                      <DeviceArt tablet={tab} height={40} />
                      <View style={{ position: 'absolute', right: -8, top: -8 }}>
                        <Medal tier={m.tier} />
                      </View>
                    </View>
                    <Text style={{ fontSize: 13, fontWeight: '900', color: T.ink, marginTop: 7 }}>
                      {(sameDay(r.started_at)
                        ? ''
                        : new Date(r.started_at).toLocaleDateString(locale(), {
                            weekday: 'short',
                          }) + ' ') + clock(r.started_at)}{' '}
                      · {md.label}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 11, fontWeight: '700', color: T.muted }}
                    >
                      {dev}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 11, fontWeight: '700', color: T.muted }}
                    >
                      {tr('screenBreakPath.usedOfTotal', {
                        used: mins(m.used),
                        total: mins(r.granted_seconds),
                      })}
                    </Text>
                  </TouchableOpacity>
                );
              })
            : null}
        </View>
      ) : null}
      {(() => {
        const it = won.find((x) => x.r.id === open) || null;
        return (
          <BreakDetail
            item={it}
            name={name}
            dev={deviceName(it?.r.family_device_id)}
            tablet={isTablet(it?.r.family_device_id)}
            onClose={() => setOpen(null)}
          />
        );
      })()}
    </View>
  );
}

// The device page's centerpiece: a big round stop with the device drawing, a lock or child badge and a ring for a running break.
export function DeviceHero({
  tablet,
  name,
  pill,
  status,
  tone,
  progress,
  initial,
  onPress,
  a11y,
  action,
}: {
  tablet?: boolean;
  name: string;
  pill?: React.ReactNode;
  status: { icon: string; color: string; text: string; busy?: boolean };
  tone: 'ok' | 'locked' | 'running' | 'warn';
  progress?: number;
  initial?: string;
  onPress?: () => void;
  a11y: string;
  action?: React.ReactNode;
}) {
  const col = tone === 'locked' ? '#7A4FE0' : tone === 'warn' ? '#C98A0B' : '#3E86D6',
    tint = tone === 'locked' ? '#F1EAFF' : tone === 'warn' ? '#FFF6DA' : '#E5F1FF';
  const R = 66,
    C = 2 * Math.PI * R,
    { width: sw } = useWindowDimensions(),
    H = 300;
  const reduce = useReduceMotion(),
    bob = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(
      Animated.timing(bob, {
        toValue: 1,
        duration: 2400,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      })
    );
    a.start();
    return () => a.stop();
  }, [reduce]);
  const say =
    tone === 'locked'
      ? tr('screenBreakPath.appsResting')
      : tone === 'running'
        ? tr('screenBreakPath.keepGoing')
        : tone === 'warn'
          ? tr('screenBreakPath.almostReady')
          : tr('screenBreakPath.allSet');
  const edge = `M${sw} ${H - 44} C${sw * 0.84} ${H - 24} ${sw * 0.66} ${H - 24} ${sw * 0.5} ${H - 34} S${sw * 0.16} ${H - 56} 0 ${H - 36}`;
  return (
    <View style={{ alignItems: 'center', gap: 8, paddingTop: 6 }}>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', top: -8, left: -20, width: sw, height: H }}
      >
        <Svg width={sw} height={H}>
          <Defs>
            <LinearGradient id="heroMint" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#B9E9CF" stopOpacity=".85" />
              <Stop offset=".5" stopColor="#E4F6EA" stopOpacity=".75" />
              <Stop offset="1" stopColor="#C8EED9" stopOpacity=".85" />
            </LinearGradient>
          </Defs>
          <Path
            d={`M0 0 H${sw} V${H - 44} ` + edge.slice(edge.indexOf('C')) + ' Z'}
            fill="url(#heroMint)"
          />
          <Path d={edge} stroke="#fff" strokeWidth={1.5} fill="none" />
        </Svg>
      </View>
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          right: 0,
          top: 22,
          zIndex: 2,
          transform: [
            { translateY: bob.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -6, 0] }) },
          ],
        }}
      >
        <View
          style={{
            backgroundColor: '#fff',
            borderRadius: 16,
            paddingHorizontal: 12,
            paddingVertical: 8,
            maxWidth: 110,
            shadowColor: '#000',
            shadowOpacity: 0.08,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 4 },
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: '800', color: T.ink, textAlign: 'center' }}>
            {say}
          </Text>
        </View>
      </Animated.View>
      <TouchableOpacity
        disabled={!onPress}
        onPress={onPress}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={a11y}
        accessibilityHint={onPress ? tr('screenBreakPath.opensDeviceSettings') : undefined}
        style={{ width: 148, height: 148, alignItems: 'center', justifyContent: 'center' }}
      >
        {progress != null ? (
          <Svg width={148} height={148} style={StyleSheet.absoluteFill}>
            <Circle cx={74} cy={74} r={R} stroke="#DCEAE2" strokeWidth={8} fill="none" />
            <Circle
              cx={74}
              cy={74}
              r={R}
              stroke={T.primary}
              strokeWidth={8}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${C * Math.max(0, Math.min(1, progress))} ${C}`}
              transform="rotate(-90 74 74)"
            />
          </Svg>
        ) : null}
        <View
          style={{
            width: 116,
            height: 116,
            borderRadius: 58,
            borderWidth: 6,
            borderColor: col,
            backgroundColor: tint,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: col,
            shadowOpacity: 0.55,
            shadowRadius: 0,
            shadowOffset: { width: 0, height: 7 },
          }}
        >
          <DeviceArt tablet={tablet} height={66} />
          {tone === 'locked' ? (
            <View
              style={{
                position: 'absolute',
                right: -6,
                top: -6,
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: '#7A4FE0',
                borderWidth: 3,
                borderColor: '#fff',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="lock-closed" size={19} color="#fff" />
            </View>
          ) : null}
          {initial ? (
            <View
              style={{
                position: 'absolute',
                left: -10,
                bottom: -4,
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: '#8A5BE0',
                borderWidth: 3,
                borderColor: '#fff',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#fff', fontWeight: '900', fontSize: 17 }}>{initial}</Text>
            </View>
          ) : null}
        </View>
      </TouchableOpacity>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '90%' }}>
        <Text
          numberOfLines={1}
          style={{ fontSize: 24, fontWeight: '900', color: '#0F4D3A', flexShrink: 1 }}
        >
          {name}
        </Text>
        {pill}
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          backgroundColor: '#fff',
          borderRadius: 14,
          paddingHorizontal: 12,
          paddingVertical: 6,
          maxWidth: '92%',
          shadowColor: '#DCE8E1',
          shadowOpacity: 1,
          shadowRadius: 0,
          shadowOffset: { width: 0, height: 3 },
        }}
      >
        {status.icon ? <Ionicons name={status.icon as any} size={15} color={status.color} /> : null}
        <Text
          numberOfLines={2}
          style={{ fontSize: 13, fontWeight: '800', color: status.color, flexShrink: 1 }}
        >
          {status.text}
        </Text>
      </View>
      {action}
    </View>
  );
}

// One big Lock / Unlock button; gray with a note when a break is running.
export function LockButton({
  mode,
  note,
  onPress,
}: {
  mode: 'lock' | 'unlock' | 'disabled';
  note?: string;
  onPress?: () => void;
}) {
  const lock = mode === 'lock',
    off = mode === 'disabled';
  return (
    <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 6 }}>
      <TouchableOpacity
        disabled={off}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          onPress?.();
        }}
        accessibilityRole="button"
        accessibilityState={{ disabled: off }}
        accessibilityLabel={
          lock || off ? tr('screenBreakPath.lockApps') : tr('screenBreakPath.unlockApps')
        }
        style={{
          height: 60,
          borderRadius: 22,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          marginHorizontal: 6,
          backgroundColor: off ? '#E8EEEB' : lock ? '#8A5BE0' : '#fff',
          borderWidth: lock || off ? 0 : 3,
          borderColor: T.primary,
          shadowColor: off ? '#CBD6D0' : lock ? '#5B34B8' : '#1F7E5A',
          shadowOpacity: 1,
          shadowRadius: 0,
          shadowOffset: { width: 0, height: 6 },
        }}
      >
        <Ionicons
          name={lock || off ? 'lock-closed' : 'lock-open'}
          size={22}
          color={off ? '#8A979E' : lock ? '#fff' : T.primary}
        />
        <Text
          style={{
            fontSize: 19,
            fontWeight: '900',
            color: off ? '#8A979E' : lock ? '#fff' : T.primary,
          }}
        >
          {lock || off ? tr('screenBreakPath.lockApps') : tr('screenBreakPath.unlockApps')}
        </Text>
      </TouchableOpacity>
      {note ? (
        <Text style={{ textAlign: 'center', fontSize: 12, fontWeight: '700', color: T.muted }}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

// A device's recent breaks on a winding road, with this week's totals as chips. Tap a stop for its details.
export function DeviceRoad({
  title,
  rows,
  childName,
  deviceName,
  tablet,
  today,
  week,
  breaks,
}: {
  title: string;
  rows: (MedalRow & { child_id: string })[];
  childName: (id: string) => string;
  deviceName: string;
  tablet: boolean;
  today: string;
  week: string;
  breaks: number;
}) {
  const [w, setW] = useState(0),
    [open, setOpen] = useState<string | null>(null);
  const won = rows
    .map((r) => ({ r, m: medalFor(r) }))
    .filter(
      (x): x is { r: MedalRow & { child_id: string }; m: { tier: MedalTier; used: number } } =>
        !!x.m
    )
    .sort((a, b) => b.r.started_at.localeCompare(a.r.started_at))
    .slice(0, 3);
  const STEP = 104,
    lanes = [0.24, 0.7, 0.3];
  const pts = won.map((_, i) => [w * lanes[i % 3], i * STEP + 33]);
  let path = pts.length ? `M${pts[0][0]} ${pts[0][1]}` : '';
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i],
      [x2, y2] = pts[i + 1],
      mx = (x1 + x2) / 2 + (i % 2 ? -1 : 1) * 55,
      my = (y1 + y2) / 2;
    path += ` Q${x1} ${(y1 + my) / 2} ${mx} ${my} T${x2} ${y2}`;
  }
  const clock = (iso: string) =>
    new Date(iso).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
  const day = (iso: string) =>
    dayKey(new Date(iso)) === dayKey(new Date())
      ? ''
      : new Date(iso).toLocaleDateString(locale(), { weekday: 'short' }) + ' ';
  const chip = (v: string, l: string, bg: string, c: string) => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: 4,
        backgroundColor: bg,
        borderRadius: 14,
        paddingHorizontal: 10,
        paddingVertical: 5,
      }}
    >
      <Text style={{ fontSize: 14, fontWeight: '900', color: T.ink }}>{v}</Text>
      <Text style={{ fontSize: 11, fontWeight: '800', color: c }}>{l}</Text>
    </View>
  );
  const it = won.find((x) => x.r.id === open) || null;
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: '900', color: T.ink }}>
        {title}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {chip(today, tr('screenBreakPath.todayChip'), '#E4F6EA', '#2FA67A')}
        {chip(week, tr('screenBreakPath.thisWeekChip'), '#E5F1FF', '#3E86D6')}
        {chip(
          String(breaks),
          breaks === 1 ? tr('screenBreakPath.breakSingular') : tr('screenBreakPath.breakPlural'),
          '#FFF1DA',
          '#C98A0B'
        )}
      </View>
      {won.length ? (
        <View
          onLayout={(e) => setW(e.nativeEvent.layout.width)}
          style={{ height: (won.length - 1) * STEP + 112, marginTop: 4 }}
        >
          {w && won.length > 1 ? (
            <Svg width={w} height={(won.length - 1) * STEP + 66} style={StyleSheet.absoluteFill}>
              <Path d={path} stroke="#DCEAE2" strokeWidth={16} strokeLinecap="round" fill="none" />
              <Path
                d={path}
                stroke="#fff"
                strokeWidth={3}
                strokeDasharray="2 11"
                strokeLinecap="round"
                fill="none"
              />
            </Svg>
          ) : null}
          {w
            ? won.map(({ r, m }, i) => {
                const n = childName(r.child_id),
                  c = AV[(n.charCodeAt(0) || 0) % AV.length];
                return (
                  <TouchableOpacity
                    key={r.id}
                    activeOpacity={0.8}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setOpen(r.id);
                    }}
                    accessibilityRole="button"
                    accessibilityHint={tr('screenBreakPath.showsDetails')}
                    accessibilityLabel={tr('screenBreakPath.childBreakA11ySummary', {
                      name: n,
                      date: day(r.started_at) + clock(r.started_at),
                      medal: MEDALS()[m.tier].label,
                      used: mins(m.used),
                      total: mins(r.granted_seconds),
                    })}
                    style={{
                      position: 'absolute',
                      top: i * STEP,
                      left: Math.max(0, Math.min(w - 160, w * lanes[i % 3] - 80)),
                      width: 160,
                      alignItems: 'center',
                    }}
                  >
                    <View
                      style={{
                        width: 62,
                        height: 62,
                        borderRadius: 31,
                        borderWidth: 4,
                        borderColor: '#fff',
                        backgroundColor: c,
                        alignItems: 'center',
                        justifyContent: 'center',
                        shadowColor: c,
                        shadowOpacity: 0.5,
                        shadowRadius: 0,
                        shadowOffset: { width: 0, height: 5 },
                      }}
                    >
                      <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900' }}>
                        {n.slice(0, 1).toUpperCase()}
                      </Text>
                      <View style={{ position: 'absolute', right: -9, top: -9 }}>
                        <Medal tier={m.tier} size={26} />
                      </View>
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 12, fontWeight: '900', color: T.ink, marginTop: 6 }}
                    >
                      {n} · {day(r.started_at) + clock(r.started_at)}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 11, fontWeight: '700', color: T.muted }}
                    >
                      {tr('screenBreakPath.usedOfTotal', {
                        used: mins(m.used),
                        total: mins(r.granted_seconds),
                      })}
                    </Text>
                  </TouchableOpacity>
                );
              })
            : null}
        </View>
      ) : (
        <View
          onLayout={(e) => setW(e.nativeEvent.layout.width)}
          style={{ height: 2 * STEP + 100, marginTop: 4 }}
          accessible
          accessibilityLabel={tr('screenBreakPath.noBreaksYetA11y')}
        >
          {w ? (
            <Svg width={w} height={2 * STEP + 66} style={StyleSheet.absoluteFill}>
              <Path
                d={(() => {
                  const q = [0, 1, 2].map((i) => [w * lanes[i], i * STEP + 33]);
                  let d = `M${q[0][0]} ${q[0][1]}`;
                  for (let i = 0; i < 2; i++) {
                    const [x1, y1] = q[i],
                      [x2, y2] = q[i + 1],
                      mx = (x1 + x2) / 2 + (i % 2 ? -1 : 1) * 55,
                      my = (y1 + y2) / 2;
                    d += ` Q${x1} ${(y1 + my) / 2} ${mx} ${my} T${x2} ${y2}`;
                  }
                  return d;
                })()}
                stroke="#E6EEEA"
                strokeWidth={16}
                strokeLinecap="round"
                fill="none"
              />
            </Svg>
          ) : null}
          {w
            ? [0, 1, 2].map((i) => (
                <View
                  key={i}
                  style={{
                    position: 'absolute',
                    top: i * STEP,
                    left: Math.max(0, Math.min(w - 160, w * lanes[i] - 80)),
                    width: 160,
                    alignItems: 'center',
                    opacity: i ? 0.45 : 1,
                  }}
                >
                  <View
                    style={{
                      width: 62,
                      height: 62,
                      borderRadius: 31,
                      borderWidth: 3,
                      borderStyle: 'dashed',
                      borderColor: i ? '#C9D6CF' : T.primary,
                      backgroundColor: '#fff',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons
                      name={i ? 'lock-closed' : 'flag'}
                      size={24}
                      color={i ? '#B5C4BC' : T.primary}
                    />
                  </View>
                  {i ? null : (
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '900',
                        color: T.ink,
                        marginTop: 6,
                        textAlign: 'center',
                      }}
                    >
                      {tr('screenBreakPath.firstBreakShowsHere')}
                    </Text>
                  )}
                </View>
              ))
            : null}
        </View>
      )}
      <BreakDetail
        item={it}
        name={it ? childName(it.r.child_id) : ''}
        dev={deviceName}
        tablet={tablet}
        onClose={() => setOpen(null)}
      />
    </View>
  );
}
