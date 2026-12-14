import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { MugIcon } from './MugIcon';
import { MASCOT_PREVIEW_FRAMES } from './MascotPreviewAssets';
import Ionicons from '@expo/vector-icons/Ionicons';
import { APP_THEME, CARD_EDGE } from './MoodMascot';
import { WatchGuide } from './PhoneWidgets';
import { t as tr, t, type StringKey } from './i18n';

type Slot = 'round' | 'corner' | 'wide' | 'inline';
// Names match what the Apple Watch widget picker shows (StressComplication.swift, HealthComplications.swift, DrinkComplication.swift).
type Widget = [name: string, icon: string, color: string, detail: StringKey, slots: Slot[]];
const ALL: Slot[] = ['round', 'corner', 'wide', 'inline'];
const GROUPS = (): [StringKey, Widget[]][] => [
  [
    'ww.groupMood',
    [
      [tr('common.mood'), 'happy-outline', '#8A63D2', 'ww.d.mood', ['round', 'corner', 'inline']],
      [
        tr('watchWidgets.moodAndStress'),
        'pulse',
        '#8A63D2',
        'ww.d.moodStress',
        ['round', 'wide', 'inline'],
      ],
      [
        tr('watchWidgets.stressScore'),
        'speedometer-outline',
        '#8A63D2',
        'ww.d.stress',
        ['round', 'corner', 'inline'],
      ],
    ],
  ],
  [
    'ww.groupHealth',
    [
      ['HRV', 'pulse', '#8A63D2', 'ww.d.hrv', ALL],
      [tr('watchWidgets.sleep'), 'bed-outline', '#6B5CD9', 'ww.d.sleep', ALL],
      [tr('watchWidgets.restingHeart'), 'heart', '#E04F5F', 'ww.d.rhr', ALL],
      [tr('watchWidgets.steps'), 'walk', '#3BA986', 'ww.d.steps', ALL],
    ],
  ],
  [
    'ww.groupHabits',
    [
      [tr('watchWidgets.waterToday'), 'water', '#4A9CEB', 'ww.d.water', ALL],
      [tr('watchWidgets.caffeineToday'), 'cafe', '#C48050', 'ww.d.caffeine', ALL],
      [
        tr('watchWidgets.logWater'),
        'water-outline',
        '#4A9CEB',
        'ww.d.logWater',
        ['round', 'corner'],
      ],
      [
        tr('watchWidgets.logCaffeine'),
        'cafe-outline',
        '#C48050',
        'ww.d.logCaffeine',
        ['round', 'corner'],
      ],
    ],
  ],
  [
    'ww.groupPeople',
    [
      [
        tr('watchWidgets.circle'),
        'people',
        '#E88787',
        'ww.d.circle',
        ['round', 'corner', 'inline'],
      ],
      [
        tr('watchWidgets.screenTime'),
        'timer-outline',
        '#5B8DEF',
        'ww.d.screen',
        ['round', 'wide', 'inline'],
      ],
    ],
  ],
];

const CALM = MASCOT_PREVIEW_FRAMES.disgust[0];
/** A small watch screen showing the widget's round style: the MoodPal for mood widgets, otherwise a ring with its icon. */
function WatchPreview({ icon, color }: { icon: string; color: string }) {
  const size = 38,
    stroke = 4,
    r = (size - stroke) / 2,
    len = 2 * Math.PI * r;
  return (
    <View
      style={w.watch}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {icon === 'happy-outline' || icon === 'pulse' ? (
        <Image source={CALM} style={{ width: 36, height: 36 }} />
      ) : (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Svg
            width={size}
            height={size}
            style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}
          >
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={color + '40'}
              strokeWidth={stroke}
              fill="none"
            />
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={color}
              strokeWidth={stroke}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${len * 0.65} ${len}`}
            />
          </Svg>
          {icon.startsWith('cafe') ? (
            <MugIcon size={19} />
          ) : (
            <Ionicons name={icon as any} size={15} color={color} />
          )}
        </View>
      )}
    </View>
  );
}

/** Settings › Apple Watch widgets: every MoodPals watch widget, where it fits, and how to add it. */
export function WatchWidgetsPage({ onThemes }: { onThemes: () => void }) {
  const [guide, setGuide] = useState(false);
  return (
    <View style={{ gap: 14 }}>
      <Text style={w.intro}>{t('ww.intro')}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setGuide(true)}
          style={({ pressed }) => [
            w.action,
            { backgroundColor: APP_THEME.primary },
            pressed && { opacity: 0.8 },
          ]}
        >
          <Ionicons name="help-circle" size={18} color="#fff" />
          <Text style={[w.actionText, { color: '#fff' }]}>{t('ww.howTo')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onThemes}
          style={({ pressed }) => [
            w.action,
            { backgroundColor: '#fff' },
            pressed && { opacity: 0.8 },
          ]}
        >
          <Ionicons name="color-palette-outline" size={18} color={APP_THEME.primary} />
          <Text style={[w.actionText, { color: APP_THEME.primary }]}>{t('ww.themes')}</Text>
        </Pressable>
      </View>
      {GROUPS().map(([group, items]) => (
        <View key={group} style={{ gap: 8 }}>
          <Text style={w.group}>{t(group)}</Text>
          <View style={w.list}>
            {items.map(([name, icon, color, detail, slots], i) => (
              <View
                key={name}
                accessible
                accessibilityLabel={
                  name +
                  '. ' +
                  t(detail) +
                  '. ' +
                  slots.map((s) => t(('ww.' + s) as StringKey)).join(', ')
                }
                style={[w.row, i < items.length - 1 && w.rowLine]}
              >
                <WatchPreview icon={icon} color={color} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={w.name}>{name}</Text>
                  <Text style={w.detail}>{t(detail)}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 2 }}>
                    {slots.map((s) => (
                      <View key={s} style={w.chip}>
                        <Text style={w.chipText}>{t(('ww.' + s) as StringKey)}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>
            ))}
          </View>
        </View>
      ))}
      <Modal
        visible={guide}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setGuide(false)}
      >
        <WatchGuide onClose={() => setGuide(false)} />
      </Modal>
    </View>
  );
}

const w = StyleSheet.create({
  intro: { fontSize: 14, color: '#6F6A7A', lineHeight: 20 },
  watch: {
    width: 52,
    height: 62,
    borderRadius: 16,
    backgroundColor: '#111014',
    borderWidth: 2,
    borderColor: '#2E2B35',
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 16,
    paddingVertical: 13,
    ...CARD_EDGE,
  },
  actionText: { fontSize: 14, fontWeight: '800' },
  group: { fontSize: 15, fontWeight: '900', color: APP_THEME.ink, marginTop: 4 },
  list: { backgroundColor: '#fff', borderRadius: 21, paddingHorizontal: 14, ...CARD_EDGE },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 13, alignItems: 'flex-start' },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E7E4EC' },
  name: { fontSize: 15, fontWeight: '800', color: '#252132' },
  detail: { fontSize: 12, color: '#888493', lineHeight: 17 },
  chip: { backgroundColor: '#F1EEF6', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  chipText: { fontSize: 11, fontWeight: '700', color: '#6F6A7A' },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 10,
  },
  sheetTitle: { fontSize: 24, fontWeight: '900', color: APP_THEME.ink },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    ...CARD_EDGE,
  },
  card: { backgroundColor: '#fff', borderRadius: 21, padding: 16, gap: 12, ...CARD_EDGE },
  cardTitle: { fontSize: 16, fontWeight: '900', color: APP_THEME.ink },
  num: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: APP_THEME.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: { fontSize: 12, fontWeight: '900', color: APP_THEME.primary },
  step: { flex: 1, fontSize: 14, color: '#3A3646', lineHeight: 20 },
  faq: { fontSize: 13, color: '#5E5A6B', lineHeight: 19 },
});
