import { requireOptionalNativeModule } from 'expo-modules-core';

export type CarPlayEvent =
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'mute'; on: boolean }
  | { type: 'pal'; id: string }
  | { type: 'lang'; id: string };
export type CarPlayConfig = {
  palId: string;
  lang: string;
  pals: { id: string; name: string; detail?: string; photo?: string }[];
  langs: { id: string; label: string }[];
  strings: Record<
    | 'talk'
    | 'ready'
    | 'mute'
    | 'unmute'
    | 'voice'
    | 'language'
    | 'connecting'
    | 'listening'
    | 'speaking'
    | 'saving'
    | 'ended'
    | 'end'
    | 'ok',
    string
  >;
};
export type CarCallPhase =
  'connecting' | 'listening' | 'speaking' | 'saving' | 'ended' | 'error' | 'idle';

type CarPlayModule = {
  ready(): boolean;
  setConfig(config: CarPlayConfig): void;
  setCall(phase: CarCallPhase, message: string | null): void;
  addListener(event: 'onCarPlay', listener: (e: CarPlayEvent) => void): { remove(): void };
};

const native = requireOptionalNativeModule<CarPlayModule>('MoodPalsCarPlay');

export const onCarPlayEvent = (listener: (e: CarPlayEvent) => void) =>
  native ? native.addListener('onCarPlay', listener) : { remove() {} };
/** True when the car screen is connected; call after adding the listener. */
export const carPlayReady = (): boolean => native?.ready() ?? false;
export const setCarPlayConfig = (config: CarPlayConfig) => native?.setConfig(config);
export const setCarPlayCall = (phase: CarCallPhase, message?: string) =>
  native?.setCall(phase, message ?? null);
