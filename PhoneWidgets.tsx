import React, { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Svg, { Circle, ClipPath, Defs, Path } from 'react-native-svg';
import { APP_THEME, CARD_EDGE } from './MoodMascot';
import { MugIcon } from './MugIcon';
import { PlusBadge } from './TodayUpsell';
import { CUP_VIEWBOX, cupPath, wavePath } from './Drinks';
import { MASCOT_PREVIEW_FRAMES } from './MascotPreviewAssets';
import { t, type StringKey } from './i18n';

// Previews match targets/stress-widget (StressWidget.swift, TodayWidgets.swift). Numbers are samples.
const SL = '#6B5CD9',
  ST = '#3BA986',
  DL = '#F29E29',
  WA = '#4A9CEB',
  GREAT = '#4DBB7F',
  INK = '#262133',
  GRAY = '#B3B0BF';
const CALM = MASCOT_PREVIEW_FRAMES.disgust[0];
const BANDS = ['#4DBB7F', '#8A9BEF', '#F2A56F', '#EE6F86'];

function Ring({
  v,
  color,
  icon,
  size = 78,
}: {
  v: number;
  color: string;
  icon: any;
  size?: number;
}) {
  const w = 10,
    r = (size - w) / 2,
    L = 2 * Math.PI * r;
  return (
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
          stroke={color + '2E'}
          strokeWidth={w}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={w}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${L * v} ${L}`}
        />
      </Svg>
      <View
        style={{
          width: size - 34,
          height: size - 34,
          borderRadius: size,
          backgroundColor: color + '1F',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={19} color={color} />
      </View>
    </View>
  );
}

function Glass({ level, size = 78 }: { level: number; size?: number }) {
  return (
    <Svg width={size * 0.8} height={size} viewBox={CUP_VIEWBOX}>
      <Defs>
        <ClipPath id="pwGlass">
          <Path d={cupPath()} />
        </ClipPath>
      </Defs>
      <Path d={cupPath()} fill={WA + '14'} />
      <Path d={wavePath(level, level * 10)} fill={WA} clipPath="url(#pwGlass)" />
      <Path d={cupPath()} fill="none" stroke={WA + '8C'} strokeWidth={6} />
    </Svg>
  );
}

const Card = ({ children, bg = '#fff' }: { children: React.ReactNode; bg?: string }) => (
  <View style={[p.card, { backgroundColor: bg }]}>{children}</View>
);
const Big = ({ children }: { children: React.ReactNode }) => (
  <Text style={p.big} numberOfLines={1} adjustsFontSizeToFit>
    {children}
  </Text>
);
const Unit = ({ children }: { children: string }) => <Text style={p.unit}>{children}</Text>;
// Text stays above the ring or art, so nothing covers the design.
function RingCard({
  value,
  sub,
  v,
  color,
  icon,
}: {
  value: React.ReactNode;
  sub: string;
  v: number;
  color: string;
  icon: any;
}) {
  return (
    <Card>
      <Big>{value}</Big>
      <Text style={p.sub} numberOfLines={1}>
        {sub}
      </Text>
      <View style={p.bottom}>
        <Ring v={v} color={color} icon={icon} />
      </View>
    </Card>
  );
}
function StressBar() {
  return (
    <View style={{ flexDirection: 'row', gap: 3, marginVertical: 9 }}>
      {BANDS.map((c, i) => (
        <View
          key={c}
          style={{
            flex: 1,
            height: 8,
            borderRadius: 4,
            backgroundColor: c,
            opacity: i === 0 ? 1 : 0.3,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {i === 0 ? (
            <View
              style={{
                width: 13,
                height: 13,
                borderRadius: 7,
                backgroundColor: '#fff',
                borderWidth: 3,
                borderColor: c,
              }}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

type Item = [name: StringKey, plus: boolean, card: () => React.ReactNode];
const ITEMS: Item[] = [
  [
    'pw.latest',
    false,
    () => (
      <Card>
        <Text style={p.caption} numberOfLines={1}>
          {t('pw.hrv')}
        </Text>
        <Text style={[p.level, { color: GREAT }]}>{t('pw.great')}</Text>
        <Image source={CALM} style={p.bigPal} />
      </Card>
    ),
  ],
  [
    'pw.today',
    false,
    () => (
      <Card>
        <Text style={p.cardHead} numberOfLines={1}>
          {t('pw.today')}
        </Text>
        <Text style={[p.level, { color: GREAT, marginTop: 2 }]}>{t('pw.great')}</Text>
        <StressBar />
        <View style={{ marginTop: 'auto', gap: 3 }}>
          <View style={p.stat}>
            <Ionicons name="pulse" size={13} color={GRAY} />
            <Text style={p.statText}>{t('pw.hrvStat')}</Text>
          </View>
          <View style={p.stat}>
            <Ionicons name="flash" size={13} color={GRAY} />
            <Text style={p.statText}>{t('pw.energyStat')}</Text>
          </View>
        </View>
      </Card>
    ),
  ],
  [
    'pw.sleep',
    false,
    () => (
      <RingCard
        value={
          <>
            7<Unit>h </Unit>20<Unit>m</Unit>
          </>
        }
        sub={t('pw.ofSleep')}
        v={0.92}
        color={SL}
        icon="moon"
      />
    ),
  ],
  [
    'pw.steps',
    false,
    () => <RingCard value="6,240" sub={t('pw.ofSteps')} v={0.62} color={ST} icon="walk" />,
  ],
  [
    'pw.daylight',
    false,
    () => (
      <RingCard
        value={
          <>
            14<Unit> min</Unit>
          </>
        }
        sub={t('pw.ofDaylight')}
        v={0.7}
        color={DL}
        icon="sunny"
      />
    ),
  ],
  [
    'pw.water',
    true,
    () => (
      <Card>
        <Big>
          40<Unit> oz</Unit>
        </Big>
        <Text style={p.sub}>{t('pw.ofWater')}</Text>
        <View style={p.bottom}>
          <Glass level={0.62} />
        </View>
      </Card>
    ),
  ],
  [
    'pw.caffeine',
    true,
    () => (
      <Card>
        <Big>
          160<Unit> mg</Unit>
        </Big>
        <Text style={p.sub}>{t('pw.ofCaffeine')}</Text>
        <View style={p.bottom}>
          <MugIcon size={82} level={0.4} />
        </View>
      </Card>
    ),
  ],
];

// Tutorial drawings: flat MoodPals-purple phones, cropped at the bottom, with a hand showing where to tap.
const OL = '#B7A3F0',
  FILL = '#F3EFFD',
  PEACH = '#F6B38A',
  HAND = '#8A63D2';
function Scene({
  children,
  h = 170,
  hand,
}: {
  children: React.ReactNode;
  h?: number;
  hand: { left?: number; right?: number; top?: number; bottom?: number };
}) {
  return (
    <View
      style={[g.scene, { height: h }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[g.side, { left: 2, top: 46 }]} />
      <View style={[g.side, { left: 2, top: 80 }]} />
      <View style={[g.side, { right: 2, top: 66, height: 34 }]} />
      <View style={[g.phone, { height: h + 40 }]}>
        <View style={g.bar}>
          <View style={[g.barPill, { backgroundColor: PEACH }]} />
          <View style={g.island} />
          <View style={[g.barPill, { backgroundColor: '#fff' }]} />
        </View>
        {children}
      </View>
      <View style={[g.hand, hand]}>
        <MaterialCommunityIcons name="hand-pointing-up" size={46} color={HAND} style={g.handIcon} />
      </View>
    </View>
  );
}
const Tile = ({ minus = true }: { minus?: boolean }) => (
  <View style={g.tile}>
    {minus ? (
      <View style={g.minus}>
        <View style={g.dash} />
      </View>
    ) : null}
  </View>
);
const HOME_SCENES: (() => React.ReactNode)[] = [
  () => (
    <Scene hand={{ right: 44, bottom: 6 }}>
      <View style={g.tiles}>
        {Array.from({ length: 12 }, (_, i) => (
          <Tile key={i} />
        ))}
      </View>
    </Scene>
  ),
  () => (
    <Scene hand={{ left: 150, top: 104 }}>
      <View style={g.editRow}>
        <View style={g.edit}>
          <Text style={g.editText}>{t('pw.edit')}</Text>
        </View>
      </View>
      <View style={g.peach}>
        <View style={g.peachRow}>
          <Ionicons name="add-circle" size={15} color="#fff" />
          <Text style={g.peachText} numberOfLines={1}>
            {t('pw.addWidget')}
          </Text>
        </View>
        <View style={g.peachBar} />
      </View>
    </Scene>
  ),
  () => (
    <Scene hand={{ right: 40, top: 112 }}>
      <View style={g.sheet}>
        <View style={g.search}>
          <Ionicons name="search" size={13} color={OL} />
          <Text style={g.searchText}>MoodPals</Text>
        </View>
        <View style={g.appRow}>
          <Image source={MASCOT_PREVIEW_FRAMES.joy[40]} style={{ width: 26, height: 26 }} />
          <Text style={g.appText}>MoodPals</Text>
          <Ionicons name="chevron-forward" size={14} color={OL} />
        </View>
      </View>
    </Scene>
  ),
  () => (
    <Scene h={232} hand={{ right: 30, bottom: 22 }}>
      <View style={g.sheet}>
        <View style={g.mini}>
          <Text style={g.miniCap} numberOfLines={1}>
            {t('pw.latest')}
          </Text>
          <Text style={g.miniBig}>{t('pw.great')}</Text>
          <Image source={CALM} style={{ width: 46, height: 46, alignSelf: 'center' }} />
        </View>
        <View style={g.dots}>
          {[1, 0, 0].map((on, i) => (
            <View key={i} style={[g.dot, on ? { backgroundColor: HAND } : null]} />
          ))}
        </View>
        <View style={g.add}>
          <Text style={g.addText} numberOfLines={1}>
            {t('pw.addWidget')}
          </Text>
        </View>
      </View>
    </Scene>
  ),
];
const LOCK_SCENES: (() => React.ReactNode)[] = [
  () => (
    <Scene hand={{ right: 40, top: 128 }}>
      <Text style={g.clock}>9:41</Text>
      <View style={g.customize}>
        <Text style={g.editText}>{t('pw.customize')}</Text>
      </View>
    </Scene>
  ),
  () => (
    <Scene hand={{ right: 48, top: 110 }}>
      <Text style={g.clock}>9:41</Text>
      <View style={g.slot}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={g.round}>
            {i === 0 ? <Image source={CALM} style={{ width: 20, height: 20 }} /> : null}
          </View>
        ))}
      </View>
    </Scene>
  ),
];
const HOME: StringKey[] = ['pw.step1', 'pw.step2', 'pw.step3', 'pw.step4'];
const LOCK: StringKey[] = ['pw.lock1', 'pw.lock2'];
function Steps({
  title,
  keys,
  scenes,
}: {
  title: StringKey;
  keys: StringKey[];
  scenes: (() => React.ReactNode)[];
}) {
  return (
    <View style={g.panel}>
      <Text style={g.title} accessibilityRole="header">
        {t(title)}
      </Text>
      {keys.map((k, i) => (
        <View key={k} style={{ gap: 14 }}>
          <View style={g.stepRow}>
            <View style={g.num}>
              <Text style={g.numText}>{i + 1}</Text>
            </View>
            <Text style={g.step}>{t(k)}</Text>
          </View>
          {scenes[i]()}
        </View>
      ))}
    </View>
  );
}

// Watch drawings for the Apple Watch tutorial, in the same flat style.
function WatchScene({
  children,
  hand,
}: {
  children: React.ReactNode;
  hand: { left?: number; right?: number; top?: number; bottom?: number };
}) {
  return (
    <View
      style={[g.scene, { height: 196 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[g.band, { top: 0 }]} />
      <View style={[g.band, { bottom: 0 }]} />
      <View style={g.watchBody}>{children}</View>
      <View style={[g.crown, { top: 62 }]} />
      <View style={[g.crown, { top: 100, height: 18, backgroundColor: OL }]} />
      <View style={[g.hand, hand]}>
        <MaterialCommunityIcons name="hand-pointing-up" size={46} color={HAND} style={g.handIcon} />
      </View>
    </View>
  );
}
const Time = ({ size = 30 }: { size?: number }) => (
  <Text style={[g.clock, { fontSize: size }]}>10:09</Text>
);
const PalRow = ({ hot = true }: { hot?: boolean }) => (
  <View
    style={[g.appRow, !hot && { borderColor: 'transparent' }, { paddingHorizontal: 6, gap: 6 }]}
  >
    <Image source={MASCOT_PREVIEW_FRAMES.joy[40]} style={{ width: 20, height: 20 }} />
    <Text style={[g.appText, { fontSize: 12 }]} numberOfLines={1}>
      MoodPals
    </Text>
  </View>
);
const MiniWatch = ({ hot }: { hot?: boolean }) => (
  <View style={[g.miniWatch, hot && { borderColor: HAND }]}>
    <Text style={{ fontSize: 9, fontWeight: '800', color: OL }}>10:09</Text>
  </View>
);
const WATCH_SCENES: (() => React.ReactNode)[][] = [
  [
    () => (
      <WatchScene hand={{ right: 62, top: 112 }}>
        <Time />
        <View style={[g.edit, { alignSelf: 'center', marginTop: 14 }]}>
          <Text style={g.editText}>{t('pw.edit')}</Text>
        </View>
      </WatchScene>
    ),
    () => (
      <WatchScene hand={{ left: 70, top: 132 }}>
        <Text style={g.watchLabel} numberOfLines={1}>
          {t('ww.compl')}
        </Text>
        <Time size={24} />
        <View style={g.slots}>
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              style={[
                g.slotDot,
                i === 0 && { borderColor: HAND, borderStyle: 'dashed', backgroundColor: '#fff' },
              ]}
            />
          ))}
        </View>
      </WatchScene>
    ),
    () => (
      <WatchScene hand={{ right: 76, top: 108 }}>
        <View style={g.watchList}>
          <PalRow />
          <View style={g.listBar} />
          <View style={[g.listBar, { width: '60%' }]} />
        </View>
      </WatchScene>
    ),
  ],
  [
    () => (
      <WatchScene hand={{ right: 70, bottom: 8 }}>
        <Time size={24} />
        <View style={g.stackCard} />
        <View style={[g.stackCard, { marginHorizontal: 10, opacity: 0.6, marginTop: 4 }]} />
        <Ionicons
          name="arrow-up"
          size={16}
          color={HAND}
          style={{ alignSelf: 'center', marginTop: 4 }}
        />
      </WatchScene>
    ),
    () => (
      <WatchScene hand={{ left: 62, top: 62 }}>
        <View style={[g.stackCard, { height: 62, marginTop: 18 }]}>
          <View style={g.plus}>
            <Ionicons name="add" size={14} color="#fff" />
          </View>
        </View>
        <View style={[g.stackCard, { marginHorizontal: 10, opacity: 0.6, marginTop: 4 }]} />
      </WatchScene>
    ),
    () => (
      <WatchScene hand={{ right: 64, top: 116 }}>
        <View style={g.watchList}>
          <PalRow hot={false} />
          <View style={[g.add, { paddingVertical: 6 }]}>
            <Text style={g.addText}>{t('pw.done')}</Text>
          </View>
        </View>
      </WatchScene>
    ),
  ],
  [
    () => (
      <Scene hand={{ left: 52, top: 118 }}>
        <View style={g.sheet}>
          <Text style={[g.editText, { fontSize: 13 }]}>{t('ww.myFaces')}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <MiniWatch hot />
            <MiniWatch />
            <MiniWatch />
          </View>
        </View>
      </Scene>
    ),
    () => (
      <Scene hand={{ right: 44, top: 128 }}>
        <View style={g.sheet}>
          <View style={[g.miniWatch, { alignSelf: 'center', width: 58, height: 66 }]}>
            <View
              style={[
                g.slotDot,
                {
                  width: 18,
                  height: 18,
                  borderColor: HAND,
                  borderStyle: 'dashed',
                  backgroundColor: '#fff',
                },
              ]}
            />
            <Text style={{ fontSize: 10, fontWeight: '800', color: OL }}>10:09</Text>
          </View>
          <PalRow />
        </View>
      </Scene>
    ),
  ],
];

type Section = { title: StringKey; keys: StringKey[]; scenes: (() => React.ReactNode)[] };
function Tutorial({
  sections,
  faq,
  onClose,
}: {
  sections: Section[];
  faq: StringKey[];
  onClose: () => void;
}) {
  return (
    <View style={{ flex: 1, backgroundColor: '#F4F3F7' }}>
      <View style={g.head}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          hitSlop={8}
          onPress={onClose}
          style={({ pressed }) => [g.close, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="close" size={26} color={HAND} />
        </Pressable>
        <Text style={g.headTitle} accessibilityRole="header">
          {t('pw.tutorial')}
        </Text>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 14, paddingBottom: 40 }}>
        {sections.map((sec) => (
          <Steps key={sec.title} {...sec} />
        ))}
        <View style={g.panel}>
          <Text style={g.title}>{t('ww.faq')}</Text>
          {faq.map((k) => (
            <View key={k} style={g.stepRow}>
              <View style={[g.num, { width: 8, height: 8, marginTop: 7 }]} />
              <Text style={g.step}>{t(k)}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
const Guide = ({ onClose }: { onClose: () => void }) => (
  <Tutorial
    onClose={onClose}
    sections={[
      { title: 'pw.homeScreen', keys: HOME, scenes: HOME_SCENES },
      { title: 'pw.lock', keys: LOCK, scenes: LOCK_SCENES },
    ]}
    faq={['pw.faq1', 'pw.plusNote', 'pw.faq2', 'pw.faq3']}
  />
);
/** Apple Watch widgets › How to add: same tutorial style as the iPhone widgets page. */
export const WatchGuide = ({ onClose }: { onClose: () => void }) => (
  <Tutorial
    onClose={onClose}
    sections={[
      { title: 'ww.face', keys: ['ww.face1', 'ww.face2', 'ww.face3'], scenes: WATCH_SCENES[0] },
      { title: 'ww.stack', keys: ['ww.stack1', 'ww.stack2', 'ww.stack3'], scenes: WATCH_SCENES[1] },
      { title: 'ww.phone', keys: ['ww.phone1', 'ww.phone2'], scenes: WATCH_SCENES[2] },
    ]}
    faq={['ww.faq1', 'ww.faq2', 'ww.faq3', 'ww.faq4']}
  />
);

/** Settings › iPhone widgets: what each MoodPals Home Screen widget looks like, and how to add one. */
export function PhoneWidgetsPage() {
  const [guide, setGuide] = useState(false);
  return (
    <View style={{ gap: 14 }}>
      <View style={p.hero}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={p.heroIcon}>
            <Ionicons name="apps" size={22} color={APP_THEME.primary} />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={p.heroTitle}>{t('pw.heroTitle')}</Text>
            <Text style={p.intro}>{t('pw.intro')}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setGuide(true)}
          style={({ pressed }) => [p.howBtn, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="help-circle" size={18} color="#fff" />
          <Text style={p.howText}>{t('pw.howTo')}</Text>
          <Ionicons name="chevron-forward" size={16} color="#fff" />
        </Pressable>
      </View>
      <Text style={p.group}>{t('pw.small')}</Text>
      <View style={p.grid}>
        {ITEMS.map(([name, plus, card]) => (
          <View
            key={name}
            accessible
            accessibilityLabel={t(name) + (plus ? ', Plus' : '')}
            style={p.item}
          >
            {card()}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={p.name}>{t(name)}</Text>
              {plus ? <PlusBadge /> : null}
            </View>
          </View>
        ))}
      </View>
      <Text style={p.note}>{t('pw.sample')}</Text>
      <Modal
        visible={guide}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setGuide(false)}
      >
        <Guide onClose={() => setGuide(false)} />
      </Modal>
    </View>
  );
}

const p = StyleSheet.create({
  intro: { fontSize: 14, color: '#6F6A7A', lineHeight: 20 },
  hero: { backgroundColor: '#fff', borderRadius: 22, padding: 16, gap: 14, ...CARD_EDGE },
  heroIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: APP_THEME.primary + '1A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 17, fontWeight: '900', color: APP_THEME.ink },
  howBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 16,
    paddingVertical: 13,
    backgroundColor: APP_THEME.primary,
  },
  howText: { fontSize: 15, fontWeight: '800', color: '#fff' },
  group: {
    fontSize: 13,
    fontWeight: '800',
    color: '#8A8696',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginLeft: 4,
    marginTop: 4,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
  item: { width: '48%', alignItems: 'center', gap: 7 },
  card: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 26,
    padding: 14,
    overflow: 'hidden',
    ...CARD_EDGE,
  },
  big: { fontSize: 25, fontWeight: '800', color: INK, letterSpacing: -0.4 },
  unit: { fontSize: 15, fontWeight: '700', color: GRAY, letterSpacing: 0 },
  sub: { fontSize: 13, fontWeight: '700', color: GRAY, marginTop: 1 },
  bottom: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  caption: { fontSize: 12, fontWeight: '600', color: '#9A93AE' },
  level: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  bigPal: { position: 'absolute', width: '68%', height: '68%', left: '16%', bottom: 6 },
  cardHead: { fontSize: 13, fontWeight: '700', color: '#6E6A7C' },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statText: { fontSize: 13, fontWeight: '700', color: GRAY },
  name: { fontSize: 13.5, fontWeight: '600', color: '#3A3646' },
  note: { fontSize: 12, color: '#9A96A6', textAlign: 'center' },
});

const g = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
  },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E6E2EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headTitle: { fontSize: 19, fontWeight: '900', color: INK },
  panel: { backgroundColor: '#fff', borderRadius: 28, padding: 20, gap: 18 },
  title: { fontSize: 18, fontWeight: '800', color: INK },
  stepRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  num: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: FILL,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  numText: { fontSize: 13, fontWeight: '800', color: HAND },
  step: { flex: 1, fontSize: 16, color: INK, lineHeight: 22 },
  scene: { width: 250, alignSelf: 'center', overflow: 'hidden' },
  side: { position: 'absolute', width: 6, height: 24, borderRadius: 3, backgroundColor: OL },
  phone: {
    marginHorizontal: 8,
    borderWidth: 6,
    borderColor: OL,
    borderRadius: 38,
    backgroundColor: FILL,
    paddingTop: 12,
    paddingHorizontal: 16,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  barPill: { width: 30, height: 10, borderRadius: 5 },
  island: { width: 66, height: 15, borderRadius: 8, backgroundColor: OL },
  hand: { position: 'absolute' },
  handIcon: {
    textShadowColor: '#fff',
    textShadowRadius: 5,
    textShadowOffset: { width: 0, height: 0 },
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 16,
    paddingHorizontal: 2,
  },
  tile: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#fff' },
  minus: {
    position: 'absolute',
    left: -5,
    top: -5,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: OL,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dash: { width: 6, height: 2, borderRadius: 1, backgroundColor: '#fff' },
  editRow: { flexDirection: 'row' },
  edit: { backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 5 },
  editText: { fontSize: 12, fontWeight: '800', color: INK },
  peach: {
    marginTop: 10,
    width: 150,
    backgroundColor: PEACH,
    borderRadius: 14,
    padding: 10,
    gap: 10,
  },
  peachRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  peachText: { fontSize: 13, fontWeight: '800', color: '#fff', flexShrink: 1 },
  peachBar: { height: 10, width: 80, borderRadius: 5, backgroundColor: '#fff', opacity: 0.45 },
  sheet: { backgroundColor: '#fff', borderRadius: 18, padding: 10, gap: 10 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: FILL,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  searchText: { fontSize: 13, fontWeight: '700', color: INK },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 2,
    borderColor: OL,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  appText: { flex: 1, fontSize: 13, fontWeight: '800', color: INK },
  mini: {
    alignSelf: 'center',
    width: 110,
    backgroundColor: '#fff',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: FILL,
    padding: 9,
  },
  miniCap: { fontSize: 9, fontWeight: '700', color: GRAY },
  miniBig: { fontSize: 17, fontWeight: '900', color: GREAT },
  dots: { flexDirection: 'row', gap: 5, alignSelf: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: FILL },
  add: { backgroundColor: HAND, borderRadius: 12, paddingVertical: 8, alignItems: 'center' },
  addText: { fontSize: 13, fontWeight: '800', color: '#fff' },
  clock: {
    fontSize: 44,
    fontWeight: '800',
    color: '#fff',
    textAlign: 'center',
    letterSpacing: -1,
    textShadowColor: OL,
    textShadowRadius: 6,
  },
  customize: {
    alignSelf: 'center',
    marginTop: 24,
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  slot: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    marginTop: 10,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: HAND,
    borderRadius: 16,
    paddingVertical: 8,
    marginHorizontal: 12,
  },
  round: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  band: {
    position: 'absolute',
    left: 83,
    width: 84,
    height: 26,
    borderRadius: 10,
    backgroundColor: OL,
    opacity: 0.55,
  },
  watchBody: {
    position: 'absolute',
    top: 16,
    left: 50,
    width: 150,
    height: 164,
    borderWidth: 6,
    borderColor: OL,
    borderRadius: 44,
    backgroundColor: FILL,
    padding: 12,
    paddingTop: 16,
    justifyContent: 'center',
  },
  crown: {
    position: 'absolute',
    left: 197,
    width: 9,
    height: 26,
    borderRadius: 4,
    backgroundColor: PEACH,
  },
  watchLabel: { fontSize: 10, fontWeight: '800', color: HAND, textAlign: 'center' },
  slots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginVertical: 8 },
  slotDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#fff',
    backgroundColor: '#fff',
  },
  watchList: { backgroundColor: '#fff', borderRadius: 16, padding: 7, gap: 7 },
  listBar: { height: 8, width: '80%', borderRadius: 4, backgroundColor: FILL, marginLeft: 6 },
  stackCard: { height: 28, borderRadius: 12, backgroundColor: '#fff', marginTop: 8 },
  plus: {
    position: 'absolute',
    left: -6,
    top: -8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: PEACH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniWatch: {
    width: 40,
    height: 46,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: OL,
    backgroundColor: FILL,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
});
