import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { publishWidgetPlus } from './WidgetBridge';
import { Alert, Platform } from 'react-native';
import Purchases, { CustomerInfo, PurchasesPackage } from 'react-native-purchases';
import { supabase } from './supabase';
import { FEATURE_FLAGS } from './FeatureFlags';
import { t as tr } from './i18n';

const RC_KEY = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY || '' : '';
// Without a RevenueCat key the store runs as a local preview and no purchase is made.
export const PLUS_MOCKUP = !RC_KEY;
export const PLUS_ENTITLEMENT = 'plus';
// Free plans see the Day view for this many days of health data; Plus also gets Week/Month and 30 days.
export const FREE_HEALTH_DAYS = 7;
export const PLUS_HEALTH_DAYS = 30;

export type PlusPlan = 'weekly' | 'monthly' | 'annual';
// Extra call minutes, sold as consumables from their own RevenueCat offering.
export type MinutePackId = 'minutes_10' | 'minutes_30' | 'minutes_60';
export const MINUTES_OFFERING = 'voice_minutes';
export const MINUTE_PACKS: { id: MinutePackId; minutes: number; price: string }[] = [
  { id: 'minutes_10', minutes: 10, price: '$1.99' },
  { id: 'minutes_30', minutes: 30, price: '$4.99' },
  { id: 'minutes_60', minutes: 60, price: '$6.99' },
];
const MINUTE_PRICES = Object.fromEntries(MINUTE_PACKS.map((p) => [p.id, p.price])) as Record<
  MinutePackId,
  string
>;
// RevenueCat offering for this release's prices. Older app versions keep using the current (legacy) offering.
export const PLUS_OFFERING = 'plus_v2';
export type PlusFeature =
  | 'general'
  | 'trends'
  | 'customization'
  | 'circles'
  | 'reflections'
  | 'family'
  | 'health'
  | 'hydration'
  | 'screenBreak'
  | 'screenTime';
export type PlusPrice = {
  price: string;
  period: string;
  label: string;
  note?: string;
  perMonth?: string;
  perDay?: string;
  trialDays?: number;
};

export const PLUS_PRICES = (): Record<PlusPlan, PlusPrice> => ({
  weekly: { price: '$6.99', period: 'week', label: tr('plusStore.planWeekly'), perDay: '$1' },
  monthly: {
    price: '$12.99',
    period: 'month',
    label: tr('plusStore.planMonthly'),
    perDay: '$0.43',
  },
  annual: {
    price: '$39.99',
    period: 'year',
    label: tr('plusStore.planAnnual'),
    perDay: '$0.11',
    perMonth: '$3.33',
  },
});
const PLAN_DAYS: Record<PlusPlan, number> = { weekly: 7, monthly: 30, annual: 365 };
const perDay = (price: number, currency: string, days: number) => {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
      .format(price / days)
      .replace(/[.,]00(?=\D*$)/, '');
  } catch {
    return undefined;
  }
};

export const FEATURE_COPY = (): Record<PlusFeature, { title: string; body: string }> => ({
  general: { title: tr('plusStore.plusTitle'), body: tr('plusStore.plusSubtitle') },
  trends: { title: tr('plusStore.featureTrendsTitle'), body: tr('plusStore.featureTrendsDesc') },
  customization: {
    title: tr('plusStore.featureCustomizationTitle'),
    body: tr('plusStore.featureCustomizationDesc'),
  },
  circles: { title: tr('plusStore.featureCirclesTitle'), body: tr('plusStore.featureCirclesDesc') },
  reflections: {
    title: tr('plusStore.featureReflectionsTitle'),
    body: tr('plusStore.featureReflectionsDesc'),
  },
  health: { title: tr('plusStore.featureHealthTitle'), body: tr('plusStore.featureHealthDesc') },
  hydration: {
    title: tr('plusStore.featureHydrationTitle'),
    body: tr('plusStore.featureHydrationDesc'),
  },
  screenBreak: {
    title: tr('plusStore.featureScreenBreakTitle'),
    body: tr('plusStore.featureScreenBreakDesc'),
  },
  screenTime: {
    title: tr('plusStore.featureScreenTimeTitle'),
    body: tr('plusStore.featureScreenTimeDesc'),
  },
  family: {
    title: tr('plusStore.featureFamilyWatchesTitle'),
    body: tr('plusStore.featureFamilyWatchesDesc'),
  },
});

export const PLAN_FEATURES = (): {
  label: string;
  free: string | boolean;
  plus: string | boolean;
}[] => [
  { label: tr('plusStore.tableSixCharacters'), free: true, plus: true },
  { label: tr('plusStore.tableTalkTime'), free: false, plus: tr('plusStore.table15MinMonth') },
  { label: tr('plusStore.tableCheckInsBasicHistory'), free: true, plus: true },
  { label: tr('plusStore.tableWatchAppComplications'), free: true, plus: true },
  ...(FEATURE_FLAGS.childMoodProfiles
    ? [{ label: tr('plusStore.tableFamilyWatches'), free: '1', plus: tr('plusStore.tableUpTo4') }]
    : []),
  {
    label: tr('plusStore.tableScreenTimeStress'),
    free: tr('plusStore.table7DaysFree'),
    plus: true,
  },
  {
    label: tr('plusStore.tableFamilyScreenBreak'),
    free: tr('plusStore.table7DaysFree'),
    plus: true,
  },
  { label: tr('plusStore.tableTrendsHistory'), free: false, plus: true },
  {
    label: tr('plusStore.tableSleepFitnessHistory'),
    free: tr('plusStore.table7Days'),
    plus: tr('plusStore.table30Days'),
  },
  { label: tr('plusStore.tableHydrationReminders'), free: false, plus: true },
  { label: tr('plusStore.tableExtraCustomization'), free: false, plus: true },
  {
    label: tr('plusStore.tablePrivateCircles'),
    free: tr('plusStore.tableFriendsGroup'),
    plus: tr('plusStore.tableUnlimitedGroups'),
  },
  {
    label: tr('plusStore.featureReflectionsTitle'),
    free: false,
    plus: tr('plusStore.table100Month'),
  },
];

type PlusState = {
  isPlus: boolean;
  plusKnown: boolean;
  plan: PlusPlan | null;
  prices: Record<PlusPlan, PlusPrice>;
  available: PlusPlan[];
  plansLoaded: boolean;
  paywall: { feature: PlusFeature } | null;
  showPaywall: (feature?: PlusFeature) => void;
  hidePaywall: () => void;
  nestedPaywalls: number;
  setNestedPaywalls: React.Dispatch<React.SetStateAction<number>>;
  purchase: (plan: PlusPlan) => Promise<boolean>;
  restore: () => Promise<boolean>;
  resetToFree: () => void;
  minutePrices: Record<MinutePackId, string>;
  buyMinutes: (id: MinutePackId) => Promise<boolean>;
};
const Ctx = createContext<PlusState | null>(null);

let configured = false;
const planFor = (productId: string): PlusPlan =>
  /annual|year/i.test(productId) ? 'annual' : /week/i.test(productId) ? 'weekly' : 'monthly';
const activePlan = (info: CustomerInfo): PlusPlan | null => {
  const e = info.entitlements.active[PLUS_ENTITLEMENT];
  return e ? planFor(e.productIdentifier) : null;
};

// Days of the App Store free-trial intro offer, if the product has one.
const UNIT_DAYS: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };
const freeTrialDays = (
  i: { price: number; periodUnit: string; periodNumberOfUnits: number } | null | undefined
) =>
  i && i.price === 0
    ? i.periodNumberOfUnits * (UNIT_DAYS[i.periodUnit] || 0) || undefined
    : undefined;

export function PlusProvider({ children }: { children: React.ReactNode }) {
  const [plan, setPlan] = useState<PlusPlan | null>(null);
  // False until RevenueCat has reported the user's entitlement.
  const [plusKnown, setPlusKnown] = useState(PLUS_MOCKUP);
  const [prices, setPrices] = useState(PLUS_PRICES());
  const [packages, setPackages] = useState<Partial<Record<PlusPlan, PurchasesPackage>>>({});
  const [paywall, setPaywall] = useState<{ feature: PlusFeature } | null>(null);
  const [minutePkgs, setMinutePkgs] = useState<Partial<Record<MinutePackId, PurchasesPackage>>>({}),
    [minutePrices, setMinutePrices] = useState(MINUTE_PRICES);
  const [nestedPaywalls, setNestedPaywalls] = useState(0);
  const userRef = useRef<string | null>(null);

  useEffect(() => {
    if (PLUS_MOCKUP) return;
    let active = true;
    const apply = (info: CustomerInfo) => {
      if (active) {
        setPlan(activePlan(info));
        setPlusKnown(true);
      }
    };
    const sync = async (userId: string | undefined) => {
      if (!userId || userId === userRef.current) return;
      userRef.current = userId;
      try {
        if (!configured) {
          Purchases.configure({ apiKey: RC_KEY, appUserID: userId });
          configured = true;
        } else {
          const { customerInfo } = await Purchases.logIn(userId);
          apply(customerInfo);
        }
        Purchases.addCustomerInfoUpdateListener(apply);
        apply(await Purchases.getCustomerInfo());
        const offerings = await Purchases.getOfferings();
        const mo = offerings.all[MINUTES_OFFERING];
        if (mo && active) {
          const mp: Partial<Record<MinutePackId, PurchasesPackage>> = {};
          for (const p of mo.availablePackages)
            if (MINUTE_PACKS.some((x) => x.id === p.identifier))
              mp[p.identifier as MinutePackId] = p;
          setMinutePkgs(mp);
          setMinutePrices({
            ...MINUTE_PRICES,
            ...Object.fromEntries(Object.entries(mp).map(([k, v]) => [k, v!.product.priceString])),
          });
        }
        const offer = offerings.all[PLUS_OFFERING] ?? offerings.current;
        if (!offer || !active) return;
        const pkgs: Partial<Record<PlusPlan, PurchasesPackage>> = {};
        if (offer.weekly) pkgs.weekly = offer.weekly;
        if (offer.monthly) pkgs.monthly = offer.monthly;
        if (offer.annual) pkgs.annual = offer.annual;
        setPackages(pkgs);
        const next = { ...PLUS_PRICES() };
        (Object.keys(pkgs) as PlusPlan[]).forEach((k) => {
          const pr = pkgs[k]!.product;
          next[k] = {
            ...PLUS_PRICES()[k],
            price: pr.priceString,
            perDay: perDay(pr.price, pr.currencyCode, PLAN_DAYS[k]) ?? PLUS_PRICES()[k].perDay,
            perMonth: k === 'annual' ? perDay(pr.price, pr.currencyCode, 12) : undefined,
            trialDays: freeTrialDays(pr.introPrice),
          };
        });
        // Only advertise a free trial to customers Apple says can still get one.
        const elig = await Purchases.checkTrialOrIntroductoryPriceEligibility(
          (Object.keys(pkgs) as PlusPlan[]).map((k) => pkgs[k]!.product.identifier)
        ).catch(() => ({}) as Record<string, { status: number }>);
        (Object.keys(pkgs) as PlusPlan[]).forEach((k) => {
          if (
            elig[pkgs[k]!.product.identifier]?.status !==
            Purchases.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE
          )
            next[k].trialDays = undefined;
        });
        if (!active) return;
        setPrices(next);
      } catch (e: any) {
        console.warn('RevenueCat sync failed:', e?.message || e);
      }
    };
    supabase.auth
      .getSession()
      .then(({ data }) => sync(data.session?.user.id))
      .catch(() => {});
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) => {
      void sync(s?.user.id);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
      if (configured) Purchases.removeCustomerInfoUpdateListener(apply);
    };
  }, []);

  const showPaywall = useCallback(
    (feature: PlusFeature = 'general') => setPaywall({ feature }),
    []
  );
  const hidePaywall = useCallback(() => setPaywall(null), []);
  const purchase = useCallback(
    async (p: PlusPlan) => {
      if (PLUS_MOCKUP) {
        setPlan(p);
        return true;
      }
      const pkg = packages[p];
      if (!pkg) {
        Alert.alert(tr('plusStore.plansUnavailableTitle'), tr('plusStore.plansUnavailableBody'));
        return false;
      }
      try {
        const { customerInfo } = await Purchases.purchasePackage(pkg);
        const next = activePlan(customerInfo);
        setPlan(next);
        return next !== null;
      } catch (e: any) {
        if (!e?.userCancelled)
          Alert.alert(
            tr('plusStore.purchaseFailedTitle'),
            e?.message || tr('common.pleaseTryAgain')
          );
        return false;
      }
    },
    [packages]
  );
  const restore = useCallback(async () => {
    if (PLUS_MOCKUP) return plan !== null;
    try {
      const next = activePlan(await Purchases.restorePurchases());
      setPlan(next);
      return next !== null;
    } catch (e: any) {
      Alert.alert(tr('plusStore.restoreFailedTitle'), e?.message || tr('common.pleaseTryAgain'));
      return false;
    }
  }, [plan]);
  const buyMinutes = useCallback(
    async (id: MinutePackId) => {
      if (PLUS_MOCKUP) {
        Alert.alert(tr('plusStore.previewTitle'), tr('plusStore.previewBody'));
        return false;
      }
      const pkg = minutePkgs[id];
      if (!pkg) {
        Alert.alert(
          tr('plusStore.minutesUnavailableTitle'),
          tr('plusStore.minutesUnavailableBody')
        );
        return false;
      }
      try {
        await Purchases.purchasePackage(pkg);
        return true;
      } catch (e: any) {
        if (!e?.userCancelled)
          Alert.alert(
            tr('plusStore.purchaseFailedTitle'),
            e?.message || tr('common.pleaseTryAgain')
          );
        return false;
      }
    },
    [minutePkgs]
  );
  const resetToFree = useCallback(() => {
    if (PLUS_MOCKUP) setPlan(null);
  }, []);
  const available = useMemo(() => Object.keys(packages) as PlusPlan[], [packages]),
    plansLoaded = available.length > 0;
  useEffect(() => {
    if (plusKnown) publishWidgetPlus(plan !== null);
  }, [plan, plusKnown]);
  const value = useMemo(
    () => ({
      isPlus: plan !== null,
      plusKnown,
      plan,
      prices,
      available,
      plansLoaded,
      paywall,
      showPaywall,
      hidePaywall,
      nestedPaywalls,
      setNestedPaywalls,
      purchase,
      restore,
      resetToFree,
      minutePrices,
      buyMinutes,
    }),
    [
      minutePrices,
      buyMinutes,
      plan,
      plusKnown,
      prices,
      available,
      plansLoaded,
      paywall,
      showPaywall,
      hidePaywall,
      nestedPaywalls,
      purchase,
      restore,
      resetToFree,
    ]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlus() {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePlus must be used inside PlusProvider');
  return v;
}
