import { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { t as tr } from './i18n';

export const WATCH_COLORS = ['charcoal', 'ivory', 'navy', 'rose', 'mint', 'lavender'] as const;
export type WatchColor = (typeof WATCH_COLORS)[number];
const ink = '#251C45',
  muted = '#807694',
  purple = '#6953CA';

export const isWatchColor = (c: unknown): c is WatchColor => WATCH_COLORS.includes(c as WatchColor);
export const colorName = (c: WatchColor) => c.charAt(0).toUpperCase() + c.slice(1);

// First letters of the first and last words, or first and last letters of a single word. "Tristan" → TN, "John Smith" → JS, "A" → AA.
export function watchInitials(name: string) {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/\s+/)
    .map((w) => [...w].filter((c) => c.toLowerCase() !== c.toUpperCase()).join(''))
    .filter(Boolean);
  if (!words.length) return '--';
  const first = words[0],
    last = words[words.length - 1];
  return (
    first.charAt(0) + (words.length > 1 ? last.charAt(0) : first.charAt(first.length - 1))
  ).toUpperCase();
}

// Flat watch tile in the app's pastel palette, tinted by the watch color.
const TILE: Record<WatchColor, [string, string]> = {
  charcoal: ['#E9EDEF', '#3A4450'],
  ivory: ['#FFF7E8', '#B08A4A'],
  navy: ['#EAF1FF', '#3D5A99'],
  rose: ['#FDECE8', '#D0647A'],
  mint: ['#E4F6EA', '#23966A'],
  lavender: ['#F4EBFF', '#9B7BC8'],
};
export function WatchImage({
  color,
  name,
  width = 96,
}: {
  color: WatchColor | null;
  name: string;
  width?: number;
}) {
  const [bg, fg] = TILE[color || 'charcoal'],
    size = width * 0.86;
  return (
    <View
      style={{ width, height: width, alignItems: 'center', justifyContent: 'center' }}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          borderWidth: Math.max(3, size * 0.05),
          borderColor: fg,
          alignItems: 'center',
          justifyContent: 'center',
          gap: size * 0.01,
          shadowColor: fg,
          shadowOpacity: 0.45,
          shadowRadius: 0,
          shadowOffset: { width: 0, height: Math.max(3, size * 0.06) },
        }}
      >
        <Ionicons name="watch" size={size * 0.42} color={fg} />
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={{ fontSize: size * 0.16, fontWeight: '900', color: fg }}
        >
          {watchInitials(name)}
        </Text>
      </View>
    </View>
  );
}

export function WatchRow({
  color,
  name,
  title,
  lines,
  onPress,
  label,
}: {
  color: WatchColor | null;
  name: string;
  title: string;
  lines: string[];
  onPress: () => void;
  last?: boolean;
  label: string;
}) {
  const [first, ...rest] = lines.filter(Boolean),
    todo = rest.filter((l) => /^Choose|not linked/i.test(l)),
    more = rest.filter((l) => !todo.includes(l));
  const ok = !!first && /^Linked/.test(first);
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      activeOpacity={0.85}
      onPress={onPress}
      style={st.rowCard}
    >
      <WatchImage color={color} name={name} width={70} />
      <View style={{ flex: 1, gap: 5 }}>
        <Text style={st.rowTitle} numberOfLines={2}>
          {title}
        </Text>
        {first ? (
          <View style={[st.chip, { backgroundColor: ok ? '#E4F6EA' : '#F1EDFB' }]}>
            {ok ? <Ionicons name="checkmark-circle" size={13} color="#23966A" /> : null}
            <Text
              numberOfLines={1}
              style={{
                fontSize: 11,
                fontWeight: '800',
                color: ok ? '#23966A' : purple,
                flexShrink: 1,
              }}
            >
              {first}
            </Text>
          </View>
        ) : null}
        {more.map((l) => (
          <Text key={l} style={st.sub}>
            {l}
          </Text>
        ))}
        {todo.map((l) => (
          <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="sparkles" size={12} color={purple} />
            <Text style={{ fontSize: 11, fontWeight: '800', color: purple, flexShrink: 1 }}>
              {l}
            </Text>
          </View>
        ))}
      </View>
      <View style={st.go}>
        <Ionicons name="chevron-forward" size={18} color="#fff" />
      </View>
    </TouchableOpacity>
  );
}

export function WatchColorGrid({
  value,
  onChange,
  name,
}: {
  value: WatchColor | null;
  onChange: (c: WatchColor) => void;
  name: string;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: 10,
      }}
    >
      {WATCH_COLORS.map((c) => {
        const sel = value === c;
        return (
          <TouchableOpacity
            key={c}
            accessibilityRole="radio"
            accessibilityState={{ selected: sel }}
            accessibilityLabel={tr('watchArt.colorWatchLabel', { color: colorName(c) })}
            onPress={() => onChange(c)}
            style={[st.cell, sel && st.cellOn]}
          >
            <WatchImage color={c} name={name} width={66} />
            <Text style={{ fontWeight: '800', color: ink, marginTop: 4, fontSize: 13 }}>
              {colorName(c)}
            </Text>
            {sel ? (
              <Ionicons
                name="checkmark-circle"
                size={20}
                color={purple}
                style={{ position: 'absolute', top: 5, right: 5 }}
              />
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// Shared pieces for the watch detail pages.
export const WATCH_HERO = {
  alignItems: 'center' as const,
  gap: 8,
  backgroundColor: '#DDF3E6',
  borderRadius: 30,
  paddingVertical: 20,
  paddingHorizontal: 16,
  borderWidth: 2,
  borderColor: '#fff',
};
export const WATCH_CARD = {
  backgroundColor: '#fff',
  borderRadius: 22,
  padding: 16,
  gap: 8,
  shadowColor: '#DCE8E1',
  shadowOpacity: 1,
  shadowRadius: 0,
  shadowOffset: { width: 0, height: 4 },
};
export const WATCH_ROW = {
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  gap: 12,
  backgroundColor: '#fff',
  borderRadius: 20,
  paddingVertical: 14,
  paddingHorizontal: 16,
  minHeight: 60,
  shadowColor: '#DCE8E1',
  shadowOpacity: 1,
  shadowRadius: 0,
  shadowOffset: { width: 0, height: 4 },
};
export const WATCH_DANGER = {
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  flexDirection: 'row' as const,
  gap: 8,
  minHeight: 54,
  borderRadius: 18,
  borderWidth: 2,
  borderColor: '#F1C7D0',
  backgroundColor: '#fff',
  marginTop: 4,
  shadowColor: '#F1C7D0',
  shadowOpacity: 1,
  shadowRadius: 0,
  shadowOffset: { width: 0, height: 4 },
};

export const COLOR_NOTE = () => tr('watchArt.colorNote');

export function WatchColorSheet({
  visible,
  name,
  initial,
  onSave,
  onClose,
}: {
  visible: boolean;
  name: string;
  initial: WatchColor | null;
  onSave: (c: WatchColor) => Promise<void>;
  onClose: () => void;
}) {
  const [color, setColor] = useState<WatchColor | null>(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    if (visible) {
      setColor(initial);
      setError('');
    }
  }, [visible, initial]);
  async function save() {
    if (!color) return;
    setBusy(true);
    setError('');
    try {
      await onSave(color);
      onClose();
    } catch (e: any) {
      setError(e.message || tr('watchArt.unableToSaveColor'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={busy ? undefined : onClose}
    >
      <ScrollView contentContainerStyle={{ padding: 22, gap: 14 }}>
        <TouchableOpacity disabled={busy} onPress={onClose}>
          <Text style={{ color: purple, fontWeight: '800' }}>{tr('watchArt.back')}</Text>
        </TouchableOpacity>
        <Text style={st.title}>{tr('watchArt.watchColor')}</Text>
        <Text style={st.sub}>{COLOR_NOTE()}</Text>
        <View style={{ alignItems: 'center' }}>
          <WatchImage color={color} name={name} width={120} />
        </View>
        <WatchColorGrid value={color} onChange={setColor} name={name} />
        {error ? <Text style={[st.sub, { color: '#C64F67' }]}>{error}</Text> : null}
        <TouchableOpacity
          accessibilityRole="button"
          disabled={!color || color === initial || busy}
          onPress={() => void save()}
          style={[st.button, (!color || color === initial || busy) && { opacity: 0.45 }]}
        >
          {busy ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text style={{ color: 'white', fontWeight: '900' }}>{tr('watchArt.saveColor')}</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </Modal>
  );
}

export function SectionHeader({
  title,
  action,
  onAction,
  disabled,
}: {
  title: string;
  action: string;
  onAction: () => void;
  disabled?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
      }}
    >
      <Text style={st.title}>{title}</Text>
      <TouchableOpacity
        accessibilityRole="button"
        disabled={disabled}
        onPress={onAction}
        style={[st.pill, disabled && { opacity: 0.45 }]}
      >
        <Ionicons name="add" size={18} color="#fff" />
        <Text style={{ color: '#fff', fontWeight: '900' }}>{action}</Text>
      </TouchableOpacity>
    </View>
  );
}

const st = StyleSheet.create({
  title: { fontWeight: '900', fontSize: 20, color: ink, flexShrink: 1 },
  sub: { fontSize: 12, lineHeight: 18, color: muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: '#EEEAF4' },
  rowTitle: { fontWeight: '800', fontSize: 16, color: ink },
  cell: {
    width: '31.5%',
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#EEEAF4',
    backgroundColor: '#fff',
    shadowColor: '#E3DCF2',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 3 },
  },
  cellOn: { borderColor: purple, backgroundColor: '#F1EDFB', shadowColor: '#C9B4F5' },
  button: {
    backgroundColor: purple,
    borderRadius: 18,
    minHeight: 54,
    justifyContent: 'center',
    padding: 14,
    alignItems: 'center',
    shadowColor: '#4B39A0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 5 },
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#8A5BE0',
    borderRadius: 18,
    paddingHorizontal: 14,
    minHeight: 38,
    shadowColor: '#5B34B8',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 3 },
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 12,
    shadowColor: '#E3DCF2',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  go: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#8A5BE0',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
