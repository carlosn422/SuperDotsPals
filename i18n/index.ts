import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { en, type Strings } from './en';
import { es } from './es';

// To add a language: copy en.ts to <code>.ts, translate it, then add it to LANGUAGES and STRINGS.
export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
] as const;
export type Lang = (typeof LANGUAGES)[number]['code'];
export type LangSetting = 'auto' | Lang;
export type StringKey = keyof Strings;
const STRINGS: Record<Lang, Strings> = { en, es };
const KEY = 'moodpals.language';

export function deviceLang(): Lang {
  const code = getLocales()[0]?.languageCode;
  return LANGUAGES.some((l) => l.code === code) ? (code as Lang) : 'en';
}
let setting: LangSetting = 'auto';
let lang: Lang = deviceLang();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const getLang = () => lang;
export const getLangSetting = () => setting;
export async function loadLang() {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  setting = saved === 'en' || saved === 'es' ? saved : 'auto';
  lang = setting === 'auto' ? deviceLang() : setting;
  emit();
}
export async function setLangSetting(next: LangSetting) {
  setting = next;
  lang = next === 'auto' ? deviceLang() : next;
  emit();
  await AsyncStorage.setItem(KEY, next).catch(() => {});
}
/** Re-renders when the language changes. */
export function useLang() {
  return useSyncExternalStore((cb) => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  }, getLang);
}
export const onLangChange = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

/** t('key') or t('key',{name:'Maya'}) for "{name}" placeholders. Falls back to English. */
export function t(key: StringKey, vars?: Record<string, string | number>) {
  let s: string = STRINGS[lang][key] ?? en[key] ?? key;
  if (vars) for (const k in vars) s = s.split('{' + k + '}').join(String(vars[k]));
  return s;
}
/** Locale tag for dates and numbers, e.g. toLocaleDateString(locale()). */
export const locale = () => (lang === 'es' ? 'es-US' : 'en-US');
/** Mood names are saved in English; this shows them in the current language. */
export function moodLabel(mood: string) {
  const k = ('mood.' + mood) as StringKey;
  return k in en ? t(k) : mood;
}
