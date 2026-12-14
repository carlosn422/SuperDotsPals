import React, { useEffect } from 'react';
import {
  Alert,
  Image,
  Linking,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { APP_THEME as T, CARD_EDGE } from './MoodMascot';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Plans } from './Intro';
import { PLAN_FEATURES, PLUS_MOCKUP, PlusFeature, usePlus } from './PlusStore';
import { t as tr } from './i18n';

// iOS can't present a second modal from the root while a sheet (e.g. Circle) is up, so open sheets mount a nested copy that takes over.
/** The MoodPals wordmark centered, with a smaller "Plus" tucked under its right end. */
function PlusLogo() {
  return (
    <View
      style={s.plusLogo}
      accessible
      accessibilityRole="image"
      accessibilityLabel={tr('plusPaywall.moodPalsPlus')}
    >
      <Image
        source={require('./assets/branding/moodpals-wordmark.png')}
        style={{ width: 206, height: 45 }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
      <Text style={s.plusWord} maxFontSizeMultiplier={1.3}>
        Plus
      </Text>
    </View>
  );
}
export function PlusPaywallSheet({ nested = false }: { nested?: boolean }) {
  const { paywall, hidePaywall, nestedPaywalls, setNestedPaywalls } = usePlus();
  useEffect(() => {
    if (!nested) return;
    setNestedPaywalls((n) => n + 1);
    return () => setNestedPaywalls((n) => n - 1);
  }, [nested]);
  return (
    <Modal
      visible={!!paywall && (nested || nestedPaywalls === 0)}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={hidePaywall}
    >
      <View style={{ flex: 1, backgroundColor: '#F7FCF9' }}>
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <LinearGradient id="pbg" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#F7FCF9" />
              <Stop offset="1" stopColor="#DDF3E7" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#pbg)" />
        </Svg>
        {paywall ? <Plans onClose={hidePaywall} top={22} /> : null}
      </View>
    </Modal>
  );
}

const TRY = (): {
  feature: PlusFeature;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}[] => [
  { feature: 'trends', label: tr('plusPaywall.openTrends'), icon: 'stats-chart-outline' },
  {
    feature: 'customization',
    label: tr('plusPaywall.pickWatchColor'),
    icon: 'color-palette-outline',
  },
  { feature: 'circles', label: tr('plusPaywall.createSecondGroup'), icon: 'people-outline' },
  { feature: 'reflections', label: tr('plusPaywall.getAiReflection'), icon: 'sparkles-outline' },
];

// Apple's own subscription management page; MoodPals never cancels billing itself.
export function openManageSubscriptions() {
  void Linking.openURL('https://apps.apple.com/account/subscriptions').catch(() =>
    Alert.alert(
      tr('plusPaywall.manageSubscription'),
      tr('plusPaywall.manageSubscriptionInstructions')
    )
  );
}

export function PlusSettingsScreen({ accent }: { onBack: () => void; accent: string }) {
  const { isPlus, plan, prices, showPaywall, restore, resetToFree } = usePlus();
  return (
    <View style={{ gap: 14 }}>
      <View
        style={[s.card, { alignItems: 'center', gap: 10, paddingVertical: 22 }]}
        accessible
        accessibilityLabel={
          (isPlus ? tr('plusPaywall.moodPalsPlus') : tr('plusPaywall.moodPalsFree')) +
          '. ' +
          (isPlus && plan
            ? tr('plusPaywall.namedPlan', { plan: prices[plan].label })
            : tr('plusPaywall.freePlan'))
        }
      >
        <PlusLogo />
        <View style={[s.planChip, isPlus && { backgroundColor: '#3AA9A1' }]}>
          <Text style={[s.planChipText, isPlus && { color: '#fff' }]}>
            {isPlus
              ? plan
                ? tr('plusPaywall.namedPlan', { plan: prices[plan].label })
                : tr('plusPaywall.plusActive')
              : tr('plusPaywall.freePlan')}
          </Text>
        </View>
      </View>
      <View style={s.card}>
        <View style={s.row}>
          <Text style={[s.cell, { flex: 1.6 }]} />
          <Text style={s.head}>{tr('plusPaywall.free')}</Text>
          <Text style={[s.head, { color: T.primary }]}>Plus</Text>
        </View>
        {PLAN_FEATURES().map((f) => (
          <View key={f.label} style={s.row}>
            <Text style={[s.cell, { flex: 1.6 }]}>{f.label}</Text>
            <Cell v={f.free} />
            <Cell v={f.plus} plus />
          </View>
        ))}
      </View>
      {isPlus ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={openManageSubscriptions}
          style={s.cta}
        >
          <Text style={s.ctaText}>{tr('plusPaywall.manageSubscription')}</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => showPaywall('general')}
          style={s.cta}
        >
          <Text style={s.ctaText}>{tr('plusPaywall.upgradeToPlus')}</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() =>
          void restore().then((ok) =>
            Alert.alert(
              ok ? tr('plusPaywall.purchasesRestored') : tr('plusPaywall.nothingToRestore'),
              ok ? tr('plusPaywall.plusIsActive') : tr('plusPaywall.noSubscriptionFound')
            )
          )
        }
      >
        <Text style={s.restore}>{tr('plusPaywall.restorePurchases')}</Text>
      </TouchableOpacity>
      <Text style={s.terms}>{tr('plusPaywall.accountRequirement')}</Text>
      {PLUS_MOCKUP ? (
        <View style={[s.card, { gap: 4 }]}>
          <Text style={s.planLabel}>{tr('plusPaywall.previewPremiumMoments')}</Text>
          <Text style={s.planSub}>{tr('plusPaywall.previewDescription')}</Text>
          {TRY().map((t) => (
            <TouchableOpacity
              key={t.feature}
              onPress={() => showPaywall(t.feature)}
              style={s.tryRow}
            >
              <Ionicons name={t.icon} size={19} color={accent} />
              <Text style={[s.cell, { flex: 1 }]}>{t.label}</Text>
              <Ionicons name="lock-closed" size={14} color={T.muted} />
            </TouchableOpacity>
          ))}
          {isPlus ? (
            <TouchableOpacity onPress={resetToFree} style={s.tryRow}>
              <Ionicons name="refresh" size={19} color="#D65B79" />
              <Text style={[s.cell, { color: '#D65B79' }]}>
                {tr('plusPaywall.switchBackToFree')}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Cell({ v, plus }: { v: string | boolean; plus?: boolean }) {
  if (typeof v === 'string')
    return (
      <Text
        style={[s.head, { fontWeight: '700', color: plus ? T.primary : T.muted, fontSize: 11 }]}
      >
        {v}
      </Text>
    );
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Ionicons
        name={v ? 'checkmark-circle' : 'remove'}
        size={18}
        color={v ? (plus ? T.primary : '#8FCBAE') : '#C3CDC8'}
      />
    </View>
  );
}

const s = StyleSheet.create({
  account: {
    alignSelf: 'stretch',
    gap: 10,
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: T.border,
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  accountTitle: { fontSize: 17, fontWeight: '900', color: T.ink, textAlign: 'center' },
  accountBody: { fontSize: 13, lineHeight: 18, color: T.muted, textAlign: 'center' },
  emailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: T.border,
    backgroundColor: '#fff',
    shadowColor: '#DCE6E0',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  emailText: { fontSize: 16, fontWeight: '800', color: T.ink },
  sheet: { padding: 22, paddingBottom: 44, alignItems: 'center', gap: 14 },
  close: { alignSelf: 'flex-end', padding: 4 },
  mascot: { width: 204, height: 68, marginTop: 4, marginBottom: 6 },
  kicker: {
    fontSize: 12,
    fontWeight: '900',
    color: T.primary,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: { fontSize: 26, fontWeight: '900', color: T.ink, textAlign: 'center' },
  body: {
    fontSize: 15,
    color: T.muted,
    textAlign: 'center',
    lineHeight: 21,
    paddingHorizontal: 10,
  },
  card: {
    backgroundColor: T.surface,
    borderRadius: 20,
    padding: 16,
    gap: 12,
    alignSelf: 'stretch',
    ...CARD_EDGE,
  },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  benefitIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: T.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefitText: { flex: 1, fontSize: 14, fontWeight: '700', color: T.ink },
  plan: {
    backgroundColor: T.surface,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: T.border,
    overflow: 'hidden',
  },
  planOn: { borderColor: T.primary, backgroundColor: '#F7FDF9' },
  planTop: { borderColor: '#8FCBAE' },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15 },
  popular: { backgroundColor: '#8FCBAE', paddingVertical: 4, alignItems: 'center' },
  popularText: { color: '#fff', fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
  planLabel: { fontSize: 16, fontWeight: '900', color: T.ink },
  plusLogo: { alignSelf: 'center', marginTop: 4, marginBottom: 2 },
  plusWord: {
    alignSelf: 'flex-end',
    marginTop: -6,
    marginRight: 4,
    fontFamily: 'Fredoka_700Bold',
    fontSize: 34,
    lineHeight: 40,
    color: '#33033A',
    letterSpacing: -0.5,
  },
  planChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#E3F7EE',
  },
  planChipText: { fontFamily: 'Fredoka_700Bold', fontSize: 15, color: '#2C8A83' },
  planSub: { fontSize: 13, color: T.muted, marginTop: 2 },
  badge: { backgroundColor: T.primary, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4 },
  ribbon: {
    position: 'absolute',
    top: -11,
    left: 14,
    backgroundColor: T.primary,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  ribbonText: { color: '#fff', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  planPrice: { fontSize: 19, fontWeight: '900', color: T.ink },
  planPer: { fontSize: 12, fontWeight: '600', color: T.muted },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  cta: {
    alignSelf: 'stretch',
    backgroundColor: T.primary,
    borderRadius: 28,
    paddingVertical: 16,
    alignItems: 'center',
    shadowColor: 'rgba(30,20,60,0.3)',
    shadowOpacity: 1,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
  },
  ctaText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  restore: { color: T.primary, fontWeight: '800', fontSize: 14, textAlign: 'center', padding: 4 },
  terms: { fontSize: 11, color: T.muted, textAlign: 'center', lineHeight: 16 },
  link: { fontSize: 12, color: T.ink, fontWeight: '700', textDecorationLine: 'underline' },
  mock: { fontSize: 11, color: '#B07A9B', fontWeight: '700', textAlign: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  head: { flex: 1, textAlign: 'center', fontSize: 13, fontWeight: '900', color: T.muted },
  cell: { fontSize: 13, color: T.ink, fontWeight: '600' },
  tryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: T.border,
  },
});
