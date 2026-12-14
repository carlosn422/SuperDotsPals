import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';
import { CARD_EDGE } from './MoodMascot';
import { Ionicons } from '@expo/vector-icons';
import SuperdotMascot from './SuperdotMascot';
import { supabase } from './supabase';
import { usePlus } from './PlusStore';
import { t as tr } from './i18n';

// Watch themes are colours. Keep in sync with WatchTheme.swift and StressComplication.swift.
export const WATCH_LEVELS = () =>
  [
    { id: 'great', label: tr('watchThemesScreen.tierGreat'), face: 'Calm', color: '#4DBA80' },
    { id: 'normal', label: tr('watchThemesScreen.tierNormal'), face: 'Joyful', color: '#8A9CF0' },
    {
      id: 'elevated',
      label: tr('watchThemesScreen.tierElevated'),
      face: 'Anxious',
      color: '#F2A670',
    },
    {
      id: 'overload',
      label: tr('watchThemesScreen.tierOverload'),
      face: 'Angry',
      color: '#ED7087',
    },
  ] as const;
export const WATCH_THEMES = () =>
  [
    { id: 'purple', label: tr('watchThemesScreen.colorPurple'), color: '#7139E9', tint: '#EEE5FF' },
    { id: 'pink', label: tr('watchThemesScreen.colorPink'), color: '#E76B8A', tint: '#FFE7EE' },
    { id: 'blue', label: tr('watchThemesScreen.colorBlue'), color: '#488CD9', tint: '#E2F1FF' },
    { id: 'gold', label: tr('watchThemesScreen.colorGold'), color: '#E3A426', tint: '#FFF4CE' },
    { id: 'green', label: tr('watchThemesScreen.colorGreen'), color: '#3BA986', tint: '#E1F8ED' },
    { id: 'teal', label: tr('watchThemesScreen.colorTeal'), color: '#2BB3B1', tint: '#DDF6F5' },
    { id: 'orange', label: tr('watchThemesScreen.colorOrange'), color: '#F07B3F', tint: '#FFEBDD' },
    { id: 'red', label: tr('watchThemesScreen.colorRed'), color: '#E04F5F', tint: '#FFE3E6' },
  ] as const;
type WatchTheme = ReturnType<typeof WATCH_THEMES>[number];
const FREE_WATCH_THEMES: string[] = ['purple', 'pink', 'blue', 'gold'];
const ink = '#1D2B33',
  muted = '#6E7D86';
const card = { backgroundColor: '#fff', borderRadius: 22, padding: 16, ...CARD_EDGE } as const;

// Mirrors the watch home screen (ContentView.swift): accent glow, mascot, mood, stress line, compact Measure now, colour dot.
function WatchMock({ theme, width = 150 }: { theme: WatchTheme; width?: number }) {
  const k = width / 150;
  return (
    <View
      style={{
        width,
        height: width * 1.2,
        borderRadius: 38 * k,
        backgroundColor: '#2A2A2E',
        padding: 7 * k,
      }}
    >
      <View
        style={{
          flex: 1,
          borderRadius: 32 * k,
          backgroundColor: '#000',
          overflow: 'hidden',
          alignItems: 'center',
          paddingTop: 16 * k,
        }}
      >
        <View
          style={{
            position: 'absolute',
            top: -60 * k,
            left: -20 * k,
            right: -20 * k,
            height: 130 * k,
            borderRadius: 80 * k,
            backgroundColor: theme.color,
            opacity: 0.28,
          }}
        />
        <Text
          style={{
            position: 'absolute',
            top: 7 * k,
            right: 13 * k,
            color: '#fff',
            fontSize: 11 * k,
            fontWeight: '700',
          }}
        >
          10:09
        </Text>
        <SuperdotMascot id="Calm" size={52 * k} preview animate={false} />
        <Text style={{ color: '#fff', fontSize: 12 * k, fontWeight: '800' }}>
          {tr('watchThemesScreen.moodCalm')}
        </Text>
        <Text style={{ color: '#8E8E93', fontSize: 10 * k }}>
          {tr('watchThemesScreen.tapToChangeMood')}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 * k, marginTop: 3 * k }}>
          <SuperdotMascot id="Anxious" size={10 * k} preview animate={false} />
          <Text style={{ color: '#fff', fontSize: 7 * k }}>
            {tr('watchThemesScreen.mockStressElevated')}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 * k, marginTop: 5 * k }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 3 * k,
              backgroundColor: theme.color,
              borderRadius: 10 * k,
              paddingHorizontal: 9 * k,
              paddingVertical: 3 * k,
            }}
          >
            <Ionicons name="heart-circle" size={9 * k} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 10 * k, fontWeight: '800' }}>
              {tr('watchThemesScreen.measureNow')}
            </Text>
          </View>
          <View
            style={{
              width: 14 * k,
              height: 14 * k,
              borderRadius: 7 * k,
              backgroundColor: theme.color,
              borderWidth: 1.5,
              borderColor: '#fff',
            }}
          />
        </View>
      </View>
    </View>
  );
}

// Mirrors the corner + rectangular complications (StressComplication.swift), tinted with the theme colour.
function ComplicationMock({ theme }: { theme: WatchTheme }) {
  return (
    <View
      style={{ width: 120, height: 144, borderRadius: 31, backgroundColor: '#2A2A2E', padding: 6 }}
    >
      <View
        style={{
          flex: 1,
          borderRadius: 26,
          backgroundColor: '#000',
          padding: 9,
          justifyContent: 'space-between',
        }}
      >
        <Text
          style={{
            color: '#fff',
            fontSize: 22,
            fontWeight: '800',
            textAlign: 'center',
            marginTop: 8,
          }}
        >
          10:09
        </Text>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            backgroundColor: '#151517',
            borderRadius: 12,
            padding: 6,
          }}
        >
          <SuperdotMascot id="Anxious" size={26} preview animate={false} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: '#9a9a9f', fontSize: 10 }}>MoodPals</Text>
            <Text style={{ color: theme.color, fontSize: 11, fontWeight: '800' }}>
              {tr('watchThemesScreen.mockElevated')}
            </Text>
            <View style={{ height: 3, borderRadius: 2, backgroundColor: '#333' }}>
              <View
                style={{ width: '68%', height: 3, borderRadius: 2, backgroundColor: theme.color }}
              />
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

function Swatch({ theme, on, size = 64 }: { theme: WatchTheme; on: boolean; size?: number }) {
  return (
    <View
      style={{
        borderWidth: 3,
        borderColor: on ? theme.color : 'transparent',
        borderRadius: size,
        padding: 3,
      }}
    >
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {on ? <Ionicons name="checkmark" size={size * 0.45} color="#fff" /> : null}
      </View>
    </View>
  );
}

const GUIDE_STEPS = () => [
  tr('watchThemesScreen.guideStep1'),
  tr('watchThemesScreen.guideStep2'),
  tr('watchThemesScreen.guideStep3'),
  tr('watchThemesScreen.guideStep4'),
  tr('watchThemesScreen.guideStep5'),
];
// Modular face with the three MoodPals complications (StressComplication.swift).
function ModularFaceMock({ theme }: { theme: WatchTheme }) {
  return (
    <View
      style={{ width: 170, height: 204, borderRadius: 42, backgroundColor: '#2A2A2E', padding: 7 }}
    >
      <View style={{ flex: 1, borderRadius: 36, backgroundColor: '#000', padding: 12, gap: 8 }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: '#1C1C1E',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <SuperdotMascot id="Calm" size={28} preview animate={false} />
          </View>
          <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>10:09</Text>
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: '#151517',
            borderRadius: 12,
            padding: 6,
          }}
        >
          <SuperdotMascot id="Calm" size={34} preview animate={false} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.color, fontSize: 13, fontWeight: '800' }}>
              {tr('watchThemesScreen.moodCalm')}
            </Text>
            <Text style={{ color: '#9a9a9f', fontSize: 11 }}>
              {tr('watchThemesScreen.mockGreat')}
            </Text>
            <View style={{ height: 3, borderRadius: 2, backgroundColor: '#333' }}>
              <View
                style={{ width: '28%', height: 3, borderRadius: 2, backgroundColor: theme.color }}
              />
            </View>
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              borderWidth: 3,
              borderColor: theme.color,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>28</Text>
          </View>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#1C1C1E' }} />
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#1C1C1E' }} />
        </View>
      </View>
    </View>
  );
}

function AddToWatchFaceGuide({ theme }: { theme: WatchTheme }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % GUIDE_STEPS().length), 1800);
    return () => clearInterval(t);
  }, []);
  return (
    <View style={{ gap: 14 }}>
      <View style={[card, { alignItems: 'center', gap: 10 }]}>
        <ModularFaceMock theme={theme} />
        <Text style={{ color: muted, textAlign: 'center' }}>
          {tr('watchThemesScreen.complicationPromo')}
        </Text>
      </View>
      <View style={[card, { gap: 10 }]}>
        <Text style={{ fontWeight: '900', color: ink, fontSize: 16 }}>
          {tr('watchThemesScreen.howToAddIt')}
        </Text>
        {GUIDE_STEPS().map((t, i) => (
          <View
            key={t}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              opacity: i === step ? 1 : 0.55,
            }}
          >
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: 13,
                backgroundColor: i === step ? theme.color : theme.tint,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: i === step ? '#fff' : theme.color, fontWeight: '900' }}>
                {i + 1}
              </Text>
            </View>
            <Text style={{ color: ink, fontWeight: i === step ? '800' : '600', flex: 1 }}>{t}</Text>
          </View>
        ))}
      </View>
      <View style={[card, { gap: 8 }]}>
        <Text style={{ fontWeight: '900', color: ink, fontSize: 16 }}>
          {tr('watchThemesScreen.moodPalsComplications')}
        </Text>
        {[
          [tr('common.mood'), tr('watchThemesScreen.complicationMoodDesc')],
          [
            tr('watchThemesScreen.complicationMoodAndStress'),
            tr('watchThemesScreen.complicationMoodAndStressDesc'),
          ],
          [
            tr('watchThemesScreen.complicationStressScore'),
            tr('watchThemesScreen.complicationStressScoreDesc'),
          ],
        ].map(([a, b]) => (
          <View key={a}>
            <Text style={{ color: theme.color, fontWeight: '800' }}>{a}</Text>
            <Text style={{ color: muted, fontSize: 12 }}>{b}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function WatchThemesScreen({
  onBack,
  backLabel = tr('watchThemesScreen.settings'),
}: {
  onBack: () => void;
  backLabel?: string;
}) {
  const [current, setCurrent] = useState<string | null>(null);
  const [selected, setSelected] = useState<WatchTheme | null>(null);
  const [saving, setSaving] = useState(false);
  const [guide, setGuide] = useState(false);
  const { isPlus, showPaywall } = usePlus();
  const locked = (t: WatchTheme) => !isPlus && !FREE_WATCH_THEMES.includes(t.id);
  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('user_settings')
        .select('watch_theme')
        .eq('user_id', user.id)
        .maybeSingle();
      setCurrent((data as any)?.watch_theme || 'purple');
    })();
  }, []);
  const active = WATCH_THEMES().find((t) => t.id === current) || WATCH_THEMES()[0];
  const apply = async (t: WatchTheme) => {
    setSaving(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw Error(tr('common.signInAgain'));
      const { error } = await supabase
        .from('user_settings')
        .update({ watch_theme: t.id, updated_at: new Date().toISOString() })
        .eq('user_id', user.id);
      if (error) throw error;
      setCurrent(t.id);
      setSelected(null);
      Alert.alert(tr('watchThemesScreen.sendingToWatch'), tr('watchThemesScreen.sendingBody'));
    } catch (e: any) {
      Alert.alert(
        tr('watchThemesScreen.couldNotSaveTheme'),
        e?.message || tr('common.pleaseTryAgain')
      );
    } finally {
      setSaving(false);
    }
  };
  const back = (
    <TouchableOpacity
      onPress={guide ? () => setGuide(false) : selected ? () => setSelected(null) : onBack}
      accessibilityRole="button"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingVertical: 6,
        alignSelf: 'flex-start',
      }}
    >
      <Ionicons name="chevron-back" size={18} color={active.color} />
      <Text style={{ color: active.color, fontWeight: '800' }}>
        {guide || selected ? tr('watchThemesScreen.watchThemes') : backLabel}
      </Text>
    </TouchableOpacity>
  );
  if (guide)
    return (
      <View style={{ gap: 14 }}>
        {back}
        <Text style={{ fontSize: 28, fontWeight: '900', color: ink }}>
          {tr('watchThemesScreen.addToWatchFace')}
        </Text>
        <AddToWatchFaceGuide theme={active} />
      </View>
    );
  if (selected)
    return (
      <View style={{ gap: 14 }}>
        {back}
        <View style={[card, { alignItems: 'center', gap: 10 }]}>
          <WatchMock theme={selected} width={170} />
          <Text style={{ color: muted, textAlign: 'center' }}>
            {tr('watchThemesScreen.watchAppPreviewDesc')}
          </Text>
        </View>
        <View style={[card, { gap: 12 }]}>
          <Text style={{ fontWeight: '900', color: ink, fontSize: 16 }}>
            {tr('watchThemesScreen.statusPreview')}
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {WATCH_LEVELS().map((l) => (
              <View key={l.id} style={{ alignItems: 'center', gap: 5 }}>
                <View
                  style={{
                    width: 62,
                    height: 62,
                    borderRadius: 31,
                    backgroundColor: selected.tint,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <SuperdotMascot id={l.face} size={52} preview animate={false} />
                </View>
                <Text style={{ fontSize: 12, fontWeight: '800', color: l.color }}>{l.label}</Text>
              </View>
            ))}
          </View>
        </View>
        <View style={[card, { gap: 12, alignItems: 'center' }]}>
          <Text style={{ fontWeight: '900', color: ink, fontSize: 16, alignSelf: 'flex-start' }}>
            {tr('watchThemesScreen.watchFaceComplication')}
          </Text>
          <ComplicationMock theme={selected} />
        </View>
        <TouchableOpacity
          disabled={saving || current === selected.id}
          onPress={() => void apply(selected)}
          accessibilityRole="button"
          style={{
            backgroundColor: selected.color,
            borderRadius: 18,
            paddingVertical: 15,
            alignItems: 'center',
            opacity: saving || current === selected.id ? 0.6 : 1,
          }}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>
              {current === selected.id
                ? tr('watchThemesScreen.inUseOnWatch')
                : tr('watchThemesScreen.useOnWatch')}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    );
  return (
    <View style={{ gap: 14 }}>
      {back}
      <Text style={{ fontSize: 28, fontWeight: '900', color: ink }}>
        {tr('watchThemesScreen.watchThemes')}
      </Text>
      <View style={[card, { alignItems: 'center', gap: 8 }]}>
        {current === null ? (
          <ActivityIndicator color={active.color} />
        ) : (
          <>
            <WatchMock theme={active} width={170} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Ionicons name="sync-outline" size={14} color={active.color} />
              <Text style={{ color: muted, fontSize: 12 }}>
                {tr('watchThemesScreen.syncsAutomatically')}
              </Text>
            </View>
          </>
        )}
      </View>
      <TouchableOpacity
        onPress={() => setGuide(true)}
        accessibilityRole="button"
        style={[card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}
      >
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: active.tint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="watch-outline" size={22} color={active.color} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', color: ink, fontSize: 16 }}>
            {tr('watchThemesScreen.addToWatchFace')}
          </Text>
          <Text style={{ color: muted, fontSize: 12 }}>
            {tr('watchThemesScreen.seeMoodNextToTime')}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={muted} />
      </TouchableOpacity>
      <View style={[card, { gap: 14 }]}>
        <Text style={{ fontWeight: '900', color: ink, fontSize: 16 }}>
          {tr('watchThemesScreen.colours')}
        </Text>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            rowGap: 14,
          }}
        >
          {WATCH_THEMES().map((t) => (
            <TouchableOpacity
              key={t.id}
              onPress={() => (locked(t) ? showPaywall('customization') : setSelected(t))}
              accessibilityRole="button"
              accessibilityLabel={
                t.label +
                (t.id === current
                  ? tr('watchThemesScreen.inUseSuffix')
                  : locked(t)
                    ? tr('common.plusLocked')
                    : '')
              }
              style={{ width: '24%', alignItems: 'center' }}
            >
              <Swatch theme={t} on={t.id === current} />
              {locked(t) ? (
                <View
                  style={{
                    position: 'absolute',
                    top: 0,
                    right: 4,
                    backgroundColor: '#fff',
                    borderRadius: 11,
                    padding: 4,
                  }}
                >
                  <Ionicons name="lock-closed" size={12} color={muted} />
                </View>
              ) : null}
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </View>
  );
}
