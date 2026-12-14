import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconTile } from './IconTile';
import { APP_THEME, CARD_EDGE } from './MoodMascot';
import { AccountSummary } from './Account';
import { useReduceMotion } from './CircleComponents';
import { t, type StringKey } from './i18n';

export type MenuKey =
  | 'account'
  | 'plus'
  | 'family'
  | 'health'
  | 'notifications'
  | 'circle'
  | 'profile'
  | 'privacy'
  | 'help'
  | 'language'
  | 'apple'
  | 'watch'
  | 'phoneWidgets'
  | 'signOut'
  | 'delete'
  | 'checkin'
  | 'breathe'
  | 'call'
  | 'diary'
  | 'screen'
  | 'signal';
type Item = [key: MenuKey, icon: string, label: StringKey, color: string];

const MAIN: Item[] = [
  ['plus', 'sparkles-outline', 'menu.subscription', '#9B7BC8'],
  ['family', 'timer-outline', 'settings.family', '#23966A'],
  ['watch', 'watch-outline', 'settings.watchWidgets', '#4A8CFF'],
  ['phoneWidgets', 'phone-portrait-outline', 'settings.phoneWidgets', '#7B5CE6'],
  ['health', 'heart-outline', 'settings.health', '#DA4B31'],
  ['notifications', 'notifications-outline', 'settings.notifications', '#C98A0B'],
  ['circle', 'people-outline', 'settings.circle', '#2A9DA8'],
  ['profile', 'person-circle-outline', 'settings.profile', '#9B7BC8'],
  ['privacy', 'shield-checkmark-outline', 'settings.privacy', '#4A8CFF'],
];

const GROUPS: [StringKey, MenuKey[]][] = [
  ['menu.gWellness', ['health', 'profile', 'notifications']],
  ['menu.gPeople', ['circle', 'family']],
  ['menu.gWidgets', ['phoneWidgets', 'watch']],
];
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={m.group}>{title}</Text>
      <View style={m.card}>{children}</View>
    </View>
  );
}
function Row({
  icon,
  color,
  label,
  value,
  onPress,
  last,
}: {
  icon: string;
  color: string;
  label: string;
  value?: string;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? label + ', ' + value : label}
      onPress={onPress}
      style={({ pressed }) => [m.row, !last && m.rowLine, pressed && { opacity: 0.6 }]}
    >
      <IconTile icon={icon} color={color} size={34} />
      <Text style={m.rowText} numberOfLines={1}>
        {label}
      </Text>
      {value ? (
        <Text style={m.rowValue} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color="#B5B0BC" />
    </Pressable>
  );
}

/** Left slide-out menu: account, settings and resources. */
export function SideMenu({
  open,
  onClose,
  onPick,
  isGuest,
  appleLink,
  language,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (k: MenuKey) => void;
  isGuest: boolean;
  appleLink: boolean;
  language: string;
}) {
  const { width } = useWindowDimensions(),
    insets = useSafeAreaInsets(),
    reduce = useReduceMotion();
  const panel = Math.min(width * 0.86, 380);
  const x = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(open);
  // iOS presents one modal at a time, so a pick that opens another sheet waits until this menu is gone.
  const pending = useRef<MenuKey | null>(null);
  const flush = () => {
    const k = pending.current;
    pending.current = null;
    if (k) onPick(k);
  };
  useEffect(() => {
    if (open) setShown(true);
    const anim = Animated.timing(x, {
      toValue: open ? 1 : 0,
      duration: reduce ? 0 : 240,
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished && !open) {
        setShown(false);
        if (Platform.OS !== 'ios') flush();
      }
    });
    return () => anim.stop();
  }, [open, reduce]);
  const pick = (k: MenuKey) => {
    pending.current = k;
    onClose();
  };
  const MainRow = ({ k, last }: { k: MenuKey; last?: boolean }) => {
    const [, icon, label, color] = MAIN.find((i) => i[0] === k)!;
    return <Row icon={icon} color={color} label={t(label)} onPress={() => pick(k)} last={last} />;
  };
  const resources: [string, string, string, string | undefined, () => void][] = [
    ['help-circle-outline', '#C98A0B', t('settings.help'), undefined, () => pick('help')],
  ];
  return (
    <Modal
      visible={shown}
      transparent
      animationType="none"
      onRequestClose={onClose}
      onDismiss={flush}
      statusBarTranslucent
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(30,20,50,.32)', opacity: x }]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('menu.close')}
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        accessibilityLabel={t('menu.title')}
        style={[
          m.panel,
          {
            width: panel,
            paddingTop: insets.top + 8,
            transform: [
              { translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-panel - 20, 0] }) },
            ],
          },
        ]}
      >
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: insets.bottom + 24,
            gap: 18,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={m.head}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('menu.close')}
              hitSlop={8}
              onPress={onClose}
              style={m.close}
            >
              <Ionicons name="close" size={19} color={APP_THEME.ink} />
            </Pressable>
          </View>
          {isGuest ? (
            <View style={m.card}>
              <Row
                icon="person-circle-outline"
                color="#9B7BC8"
                label={t('settings.createAccount')}
                onPress={() => pick('account')}
                last
              />
            </View>
          ) : (
            <AccountSummary accent={APP_THEME.primary} onPlus={() => pick('plus')} />
          )}
          <Group title={t('menu.gAccount')}>
            <MainRow k="plus" last={!appleLink} />
            {appleLink ? (
              <Row
                icon="logo-apple"
                color="#252132"
                label={t('settings.apple')}
                onPress={() => pick('apple')}
                last
              />
            ) : null}
          </Group>
          {GROUPS.map(([title, keys]) => (
            <Group key={title} title={t(title)}>
              {keys.map((k, i) => (
                <MainRow key={k} k={k} last={i === keys.length - 1} />
              ))}
            </Group>
          ))}
          <Group title={t('menu.gApp')}>
            <Row
              icon="globe-outline"
              color="#2A9DA8"
              label={t('language.title')}
              value={language}
              onPress={() => pick('language')}
            />
            <MainRow k="privacy" last />
          </Group>
          <View style={{ gap: 10 }}>
            <Text style={m.section}>{t('menu.resources')}</Text>
            <View style={m.card}>
              {resources.map(([icon, color, label, value, onPress], i) => (
                <Row
                  key={label}
                  icon={icon}
                  color={color}
                  label={label}
                  value={value}
                  onPress={onPress}
                  last={i === resources.length - 1}
                />
              ))}
            </View>
          </View>
          {isGuest ? null : (
            <Pressable
              accessibilityRole="button"
              onPress={() => pick('signOut')}
              style={({ pressed }) => [m.signOut, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="log-out-outline" size={19} color="#5E5A6B" />
              <Text style={m.signOutText}>{t('settings.signOut')}</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() => pick('delete')}
            style={{ alignSelf: 'center', padding: 6 }}
          >
            <Text style={{ color: '#D65B79', fontWeight: '800', fontSize: 13 }}>
              {isGuest ? t('settings.deleteGuest') : t('settings.deleteAccount')}
            </Text>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const m = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: APP_THEME.background,
    borderTopRightRadius: 28,
    borderBottomRightRadius: 28,
    shadowColor: '#1E1432',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 6, height: 0 },
    elevation: 12,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingTop: 4 },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    ...CARD_EDGE,
  },
  section: { fontSize: 15, fontWeight: '900', color: APP_THEME.ink },
  group: {
    fontSize: 13,
    fontWeight: '800',
    color: '#8A8696',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginLeft: 4,
  },
  card: { backgroundColor: '#fff', borderRadius: 21, paddingHorizontal: 14, ...CARD_EDGE },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, minHeight: 52 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E7E4EC' },
  rowText: { flex: 1, fontSize: 15, fontWeight: '800', color: '#252132' },
  rowValue: { fontSize: 12, color: '#888493', maxWidth: 140 },
  signOut: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EDEBF0',
    borderRadius: 16,
    paddingVertical: 14,
  },
  signOutText: { fontSize: 15, fontWeight: '800', color: '#5E5A6B' },
});
