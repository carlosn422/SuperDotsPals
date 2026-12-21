import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Easing,
  ActivityIndicator,
  Image,
  ScrollView,
} from 'react-native';
import SwipeSheet from './SwipeSheet';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import Svg, { Circle } from 'react-native-svg';
import { AudioContext, AudioRecorder, AudioManager } from 'react-native-audio-api';
import { supabase } from './supabase';
import SuperdotMascot from './SuperdotMascot';
import { APP_THEME } from './MoodMascot';
import { MINUTE_PACKS, MinutePackId, usePlus } from './PlusStore';
import { useReduceMotion } from './CircleComponents';
import { t as tr, t, getLang, locale, type Lang } from './i18n';

export type VoiceGender = 'female' | 'male';
export type VoicePalId = 'maya' | 'lily' | 'grace' | 'leo' | 'sam' | 'max';
type VoicePal = {
  id: VoicePalId;
  name: string;
  gender: VoiceGender;
  tint: string;
  photo: number;
  hello: Record<Lang, number>;
};
export const VOICE_PALS: VoicePal[] = [
  {
    id: 'maya',
    name: 'Maya',
    gender: 'female',
    tint: '#DDF5EA',
    photo: require('./assets/voice/pals/maya.jpg'),
    hello: {
      en: require('./assets/voice/pals/maya.m4a'),
      es: require('./assets/voice/pals/es/maya.m4a'),
    },
  },
  {
    id: 'lily',
    name: 'Lily',
    gender: 'female',
    tint: '#FFE6D6',
    photo: require('./assets/voice/pals/lily.jpg'),
    hello: {
      en: require('./assets/voice/pals/lily.m4a'),
      es: require('./assets/voice/pals/es/lily.m4a'),
    },
  },
  {
    id: 'grace',
    name: 'Grace',
    gender: 'female',
    tint: '#ECE6FF',
    photo: require('./assets/voice/pals/grace.jpg'),
    hello: {
      en: require('./assets/voice/pals/grace.m4a'),
      es: require('./assets/voice/pals/es/grace.m4a'),
    },
  },
  {
    id: 'leo',
    name: 'Leo',
    gender: 'male',
    tint: '#DDEEFF',
    photo: require('./assets/voice/pals/leo.jpg'),
    hello: {
      en: require('./assets/voice/pals/leo.m4a'),
      es: require('./assets/voice/pals/es/leo.m4a'),
    },
  },
  {
    id: 'sam',
    name: 'Sam',
    gender: 'male',
    tint: '#E3F1DC',
    photo: require('./assets/voice/pals/sam.jpg'),
    hello: {
      en: require('./assets/voice/pals/sam.m4a'),
      es: require('./assets/voice/pals/es/sam.m4a'),
    },
  },
  {
    id: 'max',
    name: 'Max',
    gender: 'male',
    tint: '#FFF3CC',
    photo: require('./assets/voice/pals/max.jpg'),
    hello: {
      en: require('./assets/voice/pals/max.m4a'),
      es: require('./assets/voice/pals/es/max.m4a'),
    },
  },
];
export const voicePal = (id: VoicePalId) => VOICE_PALS.find((p) => p.id === id) ?? VOICE_PALS[0];
const PAL_KEY = 'moodpals.voicePal';
const RING = require('./assets/voice/ring.m4a');
// Free users hear a recorded sample call (played from the app, no Gemini) that ends with a diary entry.
const SAMPLE_LINES = (): Record<Lang, { who: 'pal' | 'you'; text: string }[]> => ({
  en: [
    { who: 'pal', text: tr('voiceFriend.sampleTurn1') },
    { who: 'you', text: tr('voiceFriend.sampleTurn2') },
    { who: 'pal', text: tr('voiceFriend.sampleTurn3') },
    { who: 'you', text: tr('voiceFriend.sampleTurn4') },
    { who: 'pal', text: tr('voiceFriend.sampleTurn5') },
    { who: 'you', text: tr('voiceFriend.sampleTurn6') },
    { who: 'pal', text: tr('voiceFriend.sampleTurn7') },
  ],
  es: [
    { who: 'pal', text: '¡Hola! Qué gusto que me llamaste. ¿Cómo estuvo tu día?' },
    {
      who: 'you',
      text: 'La verdad, algo pesado. Mi jefe adelantó mi fecha de entrega y he tenido mucho estrés toda la tarde.',
    },
    { who: 'pal', text: 'Uf, eso es mucho. ¿Qué es lo que más te pesa?' },
    { who: 'you', text: 'Creo que me preocupa no terminar a tiempo.' },
    {
      who: 'pal',
      text: 'Tiene sentido. ¿Quieres que lo agregue a tu diario, para que puedas verlo después?',
    },
    { who: 'you', text: 'Sí, por favor.' },
    {
      who: 'pal',
      text: 'Listo. Y quizás sal a caminar un rato esta noche. Te mereces un pequeño descanso.',
    },
  ],
});
const SAMPLE_DIARY = (): Record<Lang, string> => ({
  en: tr('voiceFriend.sampleDiary'),
  es: 'Mi jefe adelantó mi fecha de entrega y tuve mucho estrés toda la tarde. Me preocupa no terminar a tiempo.',
});
type SampleCall = { clip: number; times: number[]; end: number };
const SAMPLE_CALLS: Record<Lang, Record<VoicePalId, SampleCall>> = {
  en: {
    maya: {
      clip: require('./assets/voice/samples/maya.m4a'),
      times: [0.0, 3.83, 9.96, 14.96, 17.97, 22.72, 25.01],
      end: 29.82,
    },
    lily: {
      clip: require('./assets/voice/samples/lily.m4a'),
      times: [0.0, 4.15, 10.6, 15.43, 18.3, 23.21, 25.28],
      end: 29.9,
    },
    grace: {
      clip: require('./assets/voice/samples/grace.m4a'),
      times: [0.0, 3.52, 10.53, 15.56, 18.5, 23.4, 25.23],
      end: 30.02,
    },
    leo: {
      clip: require('./assets/voice/samples/leo.m4a'),
      times: [0.0, 3.48, 10.1, 14.51, 18.06, 22.27, 24.58],
      end: 28.89,
    },
    sam: {
      clip: require('./assets/voice/samples/sam.m4a'),
      times: [0.0, 3.38, 10.0, 14.49, 17.71, 22.08, 24.29],
      end: 28.49,
    },
    max: {
      clip: require('./assets/voice/samples/max.m4a'),
      times: [0.0, 3.67, 10.24, 15.05, 17.83, 22.69, 25.27],
      end: 29.88,
    },
  },
  es: {
    maya: {
      clip: require('./assets/voice/samples/es/maya.m4a'),
      times: [0.0, 4.22, 10.45, 14.72, 17.67, 22.78, 24.47],
      end: 30.14,
    },
    lily: {
      clip: require('./assets/voice/samples/es/lily.m4a'),
      times: [0.0, 3.9, 9.53, 13.13, 15.93, 20.46, 22.05],
      end: 27.22,
    },
    grace: {
      clip: require('./assets/voice/samples/es/grace.m4a'),
      times: [0.0, 3.85, 11.03, 14.81, 17.92, 23.18, 24.85],
      end: 30.49,
    },
    leo: {
      clip: require('./assets/voice/samples/es/leo.m4a'),
      times: [0.0, 3.63, 10.32, 13.99, 17.2, 21.54, 23.14],
      end: 29.14,
    },
    sam: {
      clip: require('./assets/voice/samples/es/sam.m4a'),
      times: [0.0, 3.62, 10.15, 14.3, 17.06, 21.89, 23.44],
      end: 29.06,
    },
    max: {
      clip: require('./assets/voice/samples/es/max.m4a'),
      times: [0.0, 4.04, 10.92, 14.63, 17.37, 21.96, 23.18],
      end: 28.86,
    },
  },
};

// Messages carry ~100 KB of base64 audio several times a second, so decode in bulk instead of
// growing a string one character at a time.
const decoder = typeof TextDecoder === 'function' ? new TextDecoder() : null;
function utf8(b: Uint8Array) {
  if (decoder) return decoder.decode(b);
  const u = new Uint16Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length;) {
    const c = b[i++];
    let cp =
      c < 0x80
        ? c
        : c < 0xe0
          ? ((c & 31) << 6) | (b[i++] & 63)
          : c < 0xf0
            ? ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63)
            : ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    if (cp > 0xffff) {
      cp -= 0x10000;
      u[n++] = 0xd800 | (cp >> 10);
      u[n++] = 0xdc00 | (cp & 1023);
    } else u[n++] = cp;
  }
  let s = '';
  for (let i = 0; i < n; i += 0x2000)
    s += String.fromCharCode.apply(null, u.subarray(i, Math.min(n, i + 0x2000)) as any);
  return s;
}
const WS =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=';
type Phase =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'muted'
  | 'reconnecting'
  | 'saving'
  | 'ended'
  | 'error';
type Saved = { id: string; summary: string };

export async function loadVoiceGender(): Promise<VoiceGender> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return 'female';
  const { data } = await supabase
    .from('user_settings')
    .select('voice_gender')
    .eq('user_id', user.id)
    .maybeSingle();
  return data?.voice_gender === 'male' ? 'male' : 'female';
}

export async function loadVoicePal(): Promise<VoicePalId> {
  const saved = await AsyncStorage.getItem(PAL_KEY).catch(() => null);
  if (VOICE_PALS.some((p) => p.id === saved)) return saved as VoicePalId;
  return (await loadVoiceGender()) === 'male' ? 'leo' : 'maya';
}
export async function saveVoicePal(id: VoicePalId) {
  await AsyncStorage.setItem(PAL_KEY, id).catch(() => {});
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user)
    await supabase
      .from('user_settings')
      .update({ voice_gender: voicePal(id).gender })
      .eq('user_id', user.id);
}

// Plays a bundled clip on the speaker at media volume, like a call; returns a stop function.
// Previews, the ring and calls share one speaker setup so the volume buttons control them all the same way.
const SPEAKER = {
  ios: {
    category: 'playAndRecord' as const,
    mode: 'default' as const,
    options: ['defaultToSpeaker', 'allowBluetoothHFP', 'allowBluetoothA2DP'] as (
      'defaultToSpeaker' | 'allowBluetoothHFP' | 'allowBluetoothA2DP'
    )[],
  },
};
const VOICE_GAIN = 1.25;

// One shared context plays every clip, so switching buddies or starting a sample never races a closing context.
let clipCtx: AudioContext | null = null,
  clipStop = () => {},
  clipGen = 0;
export async function playClip(clip: number, onEnd: () => void) {
  const gen = ++clipGen;
  clipStop();
  AudioManager.setSystemOptions(SPEAKER);
  await AudioManager.setAudioSessionActivity(true).catch(() => {});
  try {
    if (!clipCtx || clipCtx.state === 'closed') clipCtx = new AudioContext();
    const ctx = clipCtx;
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    const buf = await ctx.decodeAudioData(clip);
    if (gen !== clipGen) {
      onEnd();
      return () => {};
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      if (clipStop === stop) clipStop = () => {};
      onEnd();
      if (clipGen === gen) void ctx.suspend().catch(() => {});
    };
    const stop = () => {
      if (done) return;
      try {
        src.stop();
      } catch {}
      end();
    };
    src.onended = end;
    clipStop = stop;
    src.start();
    return stop;
  } catch {
    onEnd();
    return () => {};
  }
}
const B64 = Uint8Array.from(
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',
  (c) => c.charCodeAt(0)
);
let pcm = new Uint8Array(0),
  b64 = new Uint8Array(0);
// Mic frames (10 a second) as base64 PCM16, reusing the same buffers for every frame.
function toBase64(f: Float32Array) {
  const n = f.length * 2;
  if (pcm.length !== n) {
    pcm = new Uint8Array(n);
    b64 = new Uint8Array(Math.ceil(n / 3) * 4);
  }
  for (let i = 0; i < f.length; i++) {
    const v = (Math.max(-1, Math.min(1, f[i])) * 0x7fff) | 0;
    pcm[i * 2] = v & 255;
    pcm[i * 2 + 1] = (v >> 8) & 255;
  }
  let o = 0;
  for (let i = 0; i < n; i += 3) {
    const a = pcm[i],
      b = i + 1 < n ? pcm[i + 1] : 0,
      c = i + 2 < n ? pcm[i + 2] : 0;
    b64[o++] = B64[a >> 2];
    b64[o++] = B64[((a & 3) << 4) | (b >> 4)];
    b64[o++] = i + 1 < n ? B64[((b & 15) << 2) | (c >> 6)] : 61;
    b64[o++] = i + 2 < n ? B64[c & 63] : 61;
  }
  return String.fromCharCode.apply(null, b64 as any);
}
// The previous call's audio shutdown; the next call waits for it so the two never overlap.
let teardown: Promise<void> = Promise.resolve();

export default function VoiceFriend({
  visible,
  onClose,
  companion = 'calm',
  topic,
  onTextChat,
  onDiary,
  car = false,
  onCarState,
  carMuted = false,
}: {
  visible: boolean;
  onClose: () => void;
  companion?: string;
  topic?: string;
  onTextChat?: () => void;
  onDiary?: () => void;
  /** CarPlay: no iPhone screen; the call state goes to onCarState and the car screen shows it. */
  car?: boolean;
  onCarState?: (phase: Phase, message?: string) => void;
  /** CarPlay: the car screen's Mute button. */
  carMuted?: boolean;
}) {
  const { showPaywall, minutePrices, buyMinutes, isPlus, plusKnown } = usePlus();
  const sample = plusKnown && !isPlus;
  const [sampleDone, setSampleDone] = useState(false),
    [speaker, setSpeaker] = useState(''),
    [palName, setPalName] = useState('');
  const [limit, setLimit] = useState<{ cap: number; resetsAt?: string } | null>(null),
    [paused, setPaused] = useState(false),
    [left, setLeft] = useState<number | null>(null),
    [pending, setPending] = useState<number | null>(null),
    [attempt, setAttempt] = useState(0),
    [pack, setPack] = useState<MinutePackId>('minutes_30'),
    [buying, setBuying] = useState(false);
  const reduce = useReduceMotion();
  // A paused call has hung up the AI; resumeRef carries the conversation into the next call.
  const pauseRef = useRef<() => void>(() => {}),
    resumeRef = useRef('');
  useEffect(() => {
    if (!visible) {
      setPaused(false);
      setPending(null);
      resumeRef.current = '';
    }
  }, [visible]);
  useEffect(() => {
    if (!visible || car) return;
    void activateKeepAwakeAsync('voice-call').catch(() => {});
    return () => {
      void deactivateKeepAwake('voice-call').catch(() => {});
    };
  }, [visible]);
  const [phase, setPhase] = useState<Phase>('connecting'),
    [caption, setCaption] = useState(''),
    [muted, setMuted] = useState(false),
    [error, setError] = useState(''),
    [saved, setSaved] = useState<Saved | null>(null);
  const mutedRef = useRef(false);
  mutedRef.current = muted;
  useEffect(() => {
    if (car) setMuted(carMuted);
  }, [car, carMuted]);
  useEffect(() => {
    if (!car || !visible) return;
    if (limit || paused) onCarState?.('error', t('carplay.noMinutes'));
    else {
      const effective: Phase =
        muted && (phase === 'listening' || phase === 'processing') ? 'muted' : phase;
      onCarState?.(effective, phase === 'error' ? error : undefined);
    }
  }, [car, visible, phase, muted, error, limit, paused]);
  const interruptRef = useRef<() => void>(() => {});
  const pulse = useRef(new Animated.Value(0)).current;
  const audioLevel = useRef(new Animated.Value(0)).current;
  const lastLevelAt = useRef(0);
  const bumpLevel = (rms: number) => {
    if (reduce || car) return;
    const now = Date.now();
    if (now - lastLevelAt.current < 85) return;
    lastLevelAt.current = now;
    const norm = Math.min(1, Math.max(0, (rms - 0.008) / 0.14));
    Animated.timing(audioLevel, {
      toValue: norm,
      duration: 95,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };
  useEffect(() => {
    if (reduce) {
      pulse.setValue(0);
      audioLevel.setValue(0);
      return;
    }
    if (muted && (phase === 'listening' || phase === 'processing')) {
      Animated.timing(audioLevel, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start();
      const settle = Animated.timing(pulse, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      });
      settle.start();
      return () => settle.stop();
    }
    if (phase === 'speaking') {
      const a = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, {
            toValue: 1,
            duration: 620,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulse, {
            toValue: 0.25,
            duration: 620,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );
      a.start();
      return () => a.stop();
    }
    if (phase === 'connecting' || phase === 'reconnecting') {
      const a = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, {
            toValue: 0.55,
            duration: 1100,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulse, {
            toValue: 0,
            duration: 1100,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );
      a.start();
      return () => a.stop();
    }
    if (phase === 'processing' || phase === 'saving') {
      const a = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, {
            toValue: 0.45,
            duration: 850,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulse, {
            toValue: 0.1,
            duration: 850,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );
      a.start();
      return () => a.stop();
    }
    if (phase === 'listening') {
      const a = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, {
            toValue: 0.35,
            duration: 1400,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(pulse, {
            toValue: 0,
            duration: 1400,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      );
      a.start();
      return () => a.stop();
    }
    // Ease smoothly back to rest instead of snapping mid-pulse.
    const settle = Animated.timing(pulse, {
      toValue: 0,
      duration: 240,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    });
    settle.start();
    return () => settle.stop();
  }, [phase, muted, reduce]);

  useEffect(() => {
    if (!visible) return;
    let alive = true,
      ws: WebSocket | null = null,
      ctx: AudioContext | null = null,
      recorder: AudioRecorder | null = null,
      timer: any = null,
      wrapT: any = null,
      byeT: any = null,
      silT: any = null,
      lastHeard = 0,
      nudged = 0,
      decoding = Promise.resolve(),
      turn = 0,
      playEnd = 0,
      // The same, on the wall clock, in case the audio clock stalls when the car changes the audio route.
      playEndAt = 0,
      lastChunk = 0,
      hangup: any = null,
      callId: string | null = null,
      callStart = 0,
      countT: any = null,
      cdT: any = null,
      lowCall = false,
      timeUp = false,
      said = '',
      lastWho = '';
    const use = { inText: 0, inAudio: 0, outText: 0, outAudio: 0 };
    const note = (w: string, t: string) => {
      if (w !== lastWho) {
        said += w === 'u' ? '\nThem: ' : '\nYou: ';
        lastWho = w;
      }
      said = (said + t).slice(-1500);
    };
    // Reports the call's real length and tokens once, when the socket closes or the screen goes away.
    let finished = false;
    const finish = () => {
      if (finished || !callId) return;
      finished = true;
      supabase
        .rpc('finish_voice_call', {
          p_call_id: callId,
          p_seconds: Math.round((Date.now() - callStart) / 1000),
          p_input_text: use.inText,
          p_input_audio: use.inAudio,
          p_output_text: use.outText,
          p_output_audio: use.outAudio,
        })
        .then(
          () => {},
          () => {}
        );
    };
    let micStopped: Promise<unknown> = Promise.resolve();
    const stopMic = () => {
      const r = recorder;
      recorder = null;
      if (!r) return;
      try {
        r.clearOnAudioReady();
      } catch {}
      micStopped = r.stop().catch(() => {});
    };
    // Pausing hangs up the AI and records the time used, so nothing is used or billed while paused.
    pauseRef.current = () => {
      if (!alive) return;
      clearTimeout(timer);
      clearTimeout(wrapT);
      clearInterval(byeT);
      clearInterval(silT);
      clearInterval(hangup);
      clearTimeout(countT);
      clearInterval(cdT);
      stopMic();
      interruptRef.current();
      finish();
      try {
        ws?.close();
      } catch {}
      resumeRef.current = said.trim() || '(nothing yet)';
      setLeft(null);
      setPaused(true);
    };
    // Leaving the app hangs up, so Gemini never keeps running in the background.
    const appSub = AppState.addEventListener('change', (st) => {
      if (st === 'background' && alive && !car) onClose();
    });
    const add = (d: any[] | undefined, into: 'in' | 'out') => {
      for (const x of d || []) {
        const n = Number(x?.tokenCount) || 0;
        if (x?.modality === 'AUDIO') use[into === 'in' ? 'inAudio' : 'outAudio'] += n;
        else use[into === 'in' ? 'inText' : 'outText'] += n;
      }
    };
    const resuming = !!resumeRef.current;
    setPhase('connecting');
    setCaption('');
    setError('');
    if (!resuming) setSaved(null);
    setMuted(false);
    setLimit(null);
    setLeft(null);
    setSampleDone(false);
    setSpeaker('');
    if (sample && car) {
      // The recorded sample call is an iPhone demo; in the car say it's part of Plus instead.
      onCarState?.('error', t('carplay.plus'));
      onClose();
      return () => appSub.remove();
    }
    if (sample) {
      // Captions and the ending run on the clock, so the sample always finishes even if an audio event is missed.
      let stop = () => {},
        tick: any = null,
        ringT: any = null,
        endT: any = null;
      const clear = () => {
        clearInterval(tick);
        clearTimeout(ringT);
        clearTimeout(endT);
      };
      (async () => {
        const pal = voicePal(await loadVoicePal()),
          lang = getLang(),
          call = SAMPLE_CALLS[lang][pal.id],
          lines = SAMPLE_LINES()[lang];
        if (!alive) return;
        setPalName(pal.name);
        let started = false,
          ended = false;
        const finish = () => {
          if (ended || !alive) return;
          ended = true;
          clear();
          setSpeaker('');
          setCaption('');
          setSaved({ id: '', summary: SAMPLE_DIARY()[lang] });
          setSampleDone(true);
          setPhase('ended');
        };
        const begin = async () => {
          if (started || !alive) return;
          started = true;
          clearTimeout(ringT);
          const start = Date.now();
          tick = setInterval(() => {
            const sec = (Date.now() - start) / 1000;
            let i = 0;
            while (i + 1 < call.times.length && call.times[i + 1] <= sec) i++;
            const l = lines[i];
            setSpeaker(l.who === 'pal' ? pal.name : t('voice.you'));
            setCaption(l.text);
            setPhase(l.who === 'pal' ? 'speaking' : 'listening');
          }, 150);
          endT = setTimeout(finish, (call.end + 1.5) * 1000);
          stop = await playClip(call.clip, finish);
          if (!alive) stop();
        };
        ringT = setTimeout(() => void begin(), 3500);
        stop = await playClip(RING, () => void begin());
        if (!alive) stop();
      })();
      return () => {
        alive = false;
        clear();
        stop();
        appSub.remove();
      };
    }
    const fail = (m: string) => {
      if (!alive) return;
      setError(m);
      setPhase('error');
    };
    (async () => {
      try {
        if ((await AudioManager.requestRecordingPermissions()) !== 'Granted')
          return fail(t('voice.micDenied'));
        const pal = voicePal(await loadVoicePal());
        if (!alive) return;
        const { data, error: fnError } = await supabase.functions.invoke('voice-live-token', {
          body: {
            voice: pal.gender,
            pal: pal.id,
            lang: getLang(),
            memory: true,
            ...(car ? { car: true } : {}),
            ...(resuming ? { resume: resumeRef.current } : {}),
          },
        });
        if (fnError) {
          let msg = t('voice.startFailed');
          try {
            const d = await (fnError as any).context?.json?.();
            if (d?.code === 'plus_required') {
              if (car) onCarState?.('error', t('carplay.plus'));
              onClose();
              if (!car) showPaywall('reflections');
              return;
            }
            if (d?.code === 'voice_limit') {
              if (alive) {
                setLimit({ cap: Number(d.cap) || 15, resetsAt: d.resetsAt });
                setPhase('ended');
              }
              return;
            }
            if (d?.error) msg = d.error;
          } catch {}
          return fail(msg);
        }
        if (!alive || !data?.token) return;
        callId = data.callId || null;
        callStart = Date.now();
        resumeRef.current = '';
        // The call is short because minutes are running low (not just the usual call length).
        lowCall = Number(data.minutesLeft) <= Number(data.maxMinutes);
        await teardown;
        if (!alive) return;
        AudioManager.setSystemOptions(SPEAKER);
        await AudioManager.setAudioSessionActivity(true);
        if (!alive) {
          void AudioManager.setAudioSessionActivity(false).catch(() => {});
          return;
        }
        ctx = new AudioContext({ sampleRate: 24000 });
        // One soft ring while the call connects; the pal says hi when it ends.
        const ringCtx = ctx;
        let ringEnd = Date.now() + 1900;
        playEnd = ctx.currentTime + 1.9;
        void ringCtx
          .decodeAudioData(RING)
          .then((buf) => {
            if (!alive) return;
            const src = ringCtx.createBufferSource();
            src.buffer = buf;
            src.connect(ringCtx.destination);
            src.start();
            ringEnd = Date.now() + buf.duration * 1000;
            playEnd = Math.max(playEnd, ringCtx.currentTime + buf.duration);
          })
          .catch(() => {});
        // Play a short, unobtrusive readiness tone when entering the listening state.
        const playReadyCue = () => {
          if (!ctx || !alive) return;
          try {
            const osc = ctx.createOscillator(),
              gain = ctx.createGain();
            const t0 = ctx.currentTime;
            osc.type = 'sine';
            osc.frequency.setValueAtTime(587.33, t0);
            osc.frequency.exponentialRampToValueAtTime(880, t0 + 0.09);
            gain.gain.setValueAtTime(0.001, t0);
            gain.gain.linearRampToValueAtTime(0.055, t0 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + 0.15);
          } catch {}
        };
        const queue = ctx.createBufferQueueSource(),
          voice = ctx.createGain();
        voice.gain.value = VOICE_GAIN;
        queue.connect(voice);
        voice.connect(ctx.destination);
        queue.start();
        interruptRef.current = () => {
          turn++;
          queue.clearBuffers();
          playEnd = 0;
          playEndAt = 0;
          setPhase('listening');
        };
        ws = new WebSocket(WS + encodeURIComponent(data.token));
        ws.binaryType = 'arraybuffer';
        timer = setTimeout(() => {
          ws?.close();
          fail(t('voice.connectFailed'));
        }, 15000);
        ws.onopen = () => ws?.send(JSON.stringify({ setup: { model: 'models/' + data.model } }));
        ws.onclose = () => {
          clearTimeout(timer);
          clearTimeout(wrapT);
          clearInterval(byeT);
          clearInterval(silT);
          stopMic();
          finish();
          if (alive) setPhase((p) => (p === 'error' ? p : 'ended'));
        };
        ws.onerror = () => fail(t('voice.dropped'));
        ws.onmessage = async (e) => {
          const m = JSON.parse(
            typeof e.data === 'string' ? e.data : utf8(new Uint8Array(e.data as ArrayBuffer))
          );
          if (m.setupComplete) {
            clearTimeout(timer);
            if (!alive) return;
            let lastLoud = 0,
              streaming = false,
              bargeInFrames = 0,
              preroll: Float32Array[] = [];
            const mic = new AudioRecorder({ iosVoiceProcessing: car });
            recorder = mic;
            mic.onAudioReady(
              { sampleRate: 16000, bufferLength: 1600, channelCount: 1 },
              ({ buffer, numFrames }) => {
                if (mutedRef.current || hangup || ws?.readyState !== 1 || !ctx) return;
                const pcm = buffer.getChannelData(0).subarray(0, numFrames);
                let e = 0;
                for (let i = 0; i < pcm.length; i += 4) e += pcm[i] * pcm[i];
                const rms = Math.sqrt(e / Math.max(1, pcm.length / 4));
                const palTalking = ctx.currentTime < playEnd + 0.35;
                if (palTalking) {
                  // In CarPlay hardware echo cancellation (iosVoiceProcessing) is active, so sustained
                  // high-energy speech reliably indicates user barge-in (<300ms interruption response).
                  if (car && rms > 0.048) {
                    bargeInFrames++;
                    if (bargeInFrames >= 2) {
                      bargeInFrames = 0;
                      interruptRef.current();
                      lastLoud = Date.now();
                      // Fall through to immediately stream preroll + current pcm so the server
                      // receives the interruption speech before another reply chunk can close the gate.
                    } else {
                      preroll.push(pcm.slice());
                      if (preroll.length > 4) preroll.shift();
                      return;
                    }
                  } else {
                    bargeInFrames = 0;
                    return;
                  }
                }
                bargeInFrames = 0;
                bumpLevel(rms);
                // VAD: 400ms speech-prefix pre-buffer (4 x 100ms chunks) and 850ms end-of-speech silence.
                if (rms > 0.012) lastLoud = Date.now();
                if (Date.now() - lastLoud > 850) {
                  if (streaming) {
                    streaming = false;
                    ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
                    if (alive) setPhase((p) => (p === 'listening' ? 'processing' : p));
                  }
                  preroll.push(pcm.slice());
                  if (preroll.length > 4) preroll.shift();
                  return;
                }
                const send = (f: Float32Array) =>
                  ws?.send(
                    JSON.stringify({
                      realtimeInput: {
                        audio: { data: toBase64(f), mimeType: 'audio/pcm;rate=16000' },
                      },
                    })
                  );
                if (!streaming) {
                  streaming = true;
                  preroll.forEach(send);
                  preroll = [];
                }
                send(pcm);
              }
            );
            await mic.start();
            if (recorder !== mic) {
              try {
                mic.clearOnAudioReady();
              } catch {}
              void mic.stop().catch(() => {});
              return;
            }
            const hello = JSON.stringify({
              realtimeInput: {
                text: resuming
                  ? '(The call is back on after a short pause. Welcome me back warmly in one short sentence and pick up where we left off.)'
                  : topic
                    ? `(The call just started. I tapped "${topic}". Greet me warmly in one short sentence and gently ask about it.)`
                    : '(The call just started. Greet me warmly in one short sentence and ask how my day was.)',
              },
            });
            const ringWait = Math.max(0, ringEnd - Date.now());
            setTimeout(
              () => {
                if (alive && ws?.readyState === 1) ws.send(hello);
              },
              Math.max(0, ringWait - 600)
            );
            // Never display Listening while the ring audio is still blocking the mic.
            setTimeout(() => {
              if (!alive) return;
              setPhase((p) => {
                if (p === 'connecting') {
                  playReadyCue();
                  return 'listening';
                }
                return p;
              });
            }, ringWait + 80);
            const total = (data.maxMinutes || 5) * 60000,
              quiet = () =>
                !!ctx && Date.now() - lastChunk > 900 && ctx.currentTime > playEnd + 0.3;
            wrapT = setTimeout(
              () => {
                if (ws?.readyState === 1)
                  ws.send(
                    JSON.stringify({
                      clientContent: {
                        turns: [{ role: 'user', parts: [{ text: '(Note: time is almost up.)' }] }],
                        turnComplete: false,
                      },
                    })
                  );
              },
              Math.max(0, total - 60000)
            );
            byeT = setTimeout(
              () => {
                const at = Date.now();
                byeT = setInterval(() => {
                  if (!alive || ws?.readyState !== 1 || hangup) {
                    clearInterval(byeT);
                    return;
                  }
                  if (quiet() || Date.now() - at > 8000) {
                    clearInterval(byeT);
                    timeUp = true;
                    ws.send(JSON.stringify({ realtimeInput: { text: '(Note: time is up.)' } }));
                  }
                }, 400);
              },
              Math.max(0, total - 20000)
            );
            timer = setTimeout(() => {
              ws?.close();
            }, total + 25000);
            // Low on minutes: a 10-second countdown, then the call pauses so they can add minutes.
            if (lowCall)
              countT = setTimeout(
                () => {
                  if (!alive) return;
                  let n = 10;
                  setLeft(n);
                  cdT = setInterval(() => {
                    n--;
                    if (n <= 0) {
                      clearInterval(cdT);
                      pauseRef.current();
                    } else setLeft(n);
                  }, 1000);
                },
                Math.max(0, total - 10000)
              );
            // Long silence: check in once, then let them go kindly.
            lastHeard = Date.now();
            silT = setInterval(() => {
              if (
                !alive ||
                ws?.readyState !== 1 ||
                hangup ||
                mutedRef.current ||
                !quiet() ||
                nudged >= 2
              )
                return;
              if (Date.now() - Math.max(lastHeard, lastChunk) < (nudged ? 15000 : 20000)) return;
              nudged++;
              lastHeard = Date.now();
              ws.send(
                JSON.stringify({
                  realtimeInput: {
                    text: nudged === 1 ? "(Note: they've been quiet.)" : '(Note: still quiet.)',
                  },
                })
              );
            }, 1000);
          }
          const sc = m.serverContent;
          if (sc) {
            if (sc.interrupted) {
              turn++;
              queue.clearBuffers();
              playEnd = 0;
              playEndAt = 0;
              setPhase('listening');
            }
            const id = turn;
            for (const p of sc.modelTurn?.parts || [])
              if (p.inlineData?.data) {
                const chunk = p.inlineData.data;
                lastChunk = Date.now();
                setPhase('speaking');
                decoding = decoding
                  .then(async () => {
                    if (id !== turn || !ctx) return;
                    const b = await ctx.decodePCMInBase64(chunk, 24000, 1);
                    if (id === turn && ctx) {
                      const ch = b.getChannelData(0);
                      let sum = 0;
                      for (let k = 0; k < ch.length; k += 8) sum += ch[k] * ch[k];
                      bumpLevel(Math.sqrt(sum / Math.max(1, ch.length / 8)));
                      queue.enqueueBuffer(b);
                      playEnd = Math.max(playEnd, ctx.currentTime) + b.duration;
                      playEndAt = Math.max(playEndAt, Date.now()) + b.duration * 1000;
                    }
                  })
                  .catch(() => {});
              }
            if (sc.inputTranscription?.text) {
              note('u', sc.inputTranscription.text);
              setCaption('');
              lastHeard = Date.now();
              nudged = 0;
            }
            if (sc.outputTranscription?.text) {
              note('p', sc.outputTranscription.text);
              setCaption((c) => (c + sc.outputTranscription.text).slice(-220));
            }
            if (sc.turnComplete) {
              const waitMs = Math.max(200, playEndAt - Date.now() + 250);
              setTimeout(() => {
                if (alive && id === turn)
                  setPhase((p) => (p === 'speaking' ? 'listening' : p));
              }, waitMs);
            }
          }
          if (m.toolCall) {
            const responses = await Promise.all(
              (m.toolCall.functionCalls || []).map(async (f: any) => {
                if (f.name === 'end_call') {
                  // Hang up once the goodbye has finished playing, like a real call. The mic stops and the model
                  // gets no tool response, so it has nothing to answer and can't say goodbye again.
                  // In the car the mic only goes quiet: stopping it ends voice processing, and the car would move
                  // the goodbye to a different speaker.
                  if (!car) stopMic();
                  const started = Date.now();
                  if (!hangup)
                    hangup = setInterval(() => {
                      if (!alive || !ctx) return;
                      const idle =
                        Date.now() - lastChunk > 900 &&
                        (ctx.currentTime > playEnd + 0.4 || Date.now() > playEndAt + 400);
                      if (idle || Date.now() - started > 10000) {
                        clearInterval(hangup);
                        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                        if (lowCall && timeUp) pauseRef.current();
                        else onClose();
                      }
                    }, 250);
                  return null;
                }
                if (f.name === 'remember' || f.name === 'memory_check') {
                  try {
                    if (f.name === 'remember') {
                      const note = String(f.args?.note || '')
                        .trim()
                        .slice(0, 500);
                      if (!note) throw Error('empty');
                      const { error } = await supabase.from('pal_memories').insert({
                        note,
                        feeling: f.args?.feeling
                          ? String(f.args.feeling).trim().slice(0, 60)
                          : null,
                        source: 'call',
                      });
                      if (error) throw error;
                      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      return { id: f.id, name: f.name, response: { result: 'remembered' } };
                    }
                    const n = f.args?.rating == null ? NaN : Math.round(Number(f.args.rating));
                    const { error } = await supabase.rpc('pal_memory_checked', {
                      p_id: String(f.args?.id || ''),
                      p_status: String(f.args?.status || ''),
                      p_rating: n >= 0 && n <= 10 ? n : null,
                    });
                    if (error) throw error;
                    return { id: f.id, name: f.name, response: { result: 'saved' } };
                  } catch {
                    return { id: f.id, name: f.name, response: { error: 'could not save' } };
                  }
                }
                if (f.name !== 'save_journal_entry')
                  return { id: f.id, name: f.name, response: { error: 'unknown tool' } };
                if (alive) setPhase('saving');
                try {
                  const {
                    data: { user },
                  } = await supabase.auth.getUser();
                  if (!user) throw Error('signed out');
                  const summary = String(f.args?.summary || '')
                    .trim()
                    .slice(0, 2000);
                  if (!summary) throw Error('empty');
                  const { data: row, error } = await supabase
                    .from('wellness_journal')
                    .insert({
                      user_id: user.id,
                      body: summary,
                      entry_type: 'reflection',
                      mood: f.args?.mood || null,
                      stress_factors: [],
                    })
                    .select('id')
                    .single();
                  if (error) throw error;
                  if (alive) {
                    setSaved({ id: row.id, summary });
                    setPhase((p) => (p === 'saving' ? 'listening' : p));
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  }
                  return { id: f.id, name: f.name, response: { result: 'saved for today' } };
                } catch {
                  if (alive) setPhase((p) => (p === 'saving' ? 'listening' : p));
                  return { id: f.id, name: f.name, response: { error: 'could not save' } };
                }
              })
            );
            const replies = responses.filter(Boolean);
            if (replies.length)
              ws?.send(JSON.stringify({ toolResponse: { functionResponses: replies } }));
          }
          if (m.usageMetadata) {
            add(m.usageMetadata.promptTokensDetails, 'in');
            add(m.usageMetadata.responseTokensDetails, 'out');
            use.outText += Number(m.usageMetadata.thoughtsTokenCount) || 0;
          }
          if (m.goAway) setTimeout(() => ws?.close(), 1000);
        };
      } catch (e: any) {
        fail(e?.message || tr('voiceFriend.couldNotStartCall'));
      }
    })();
    return () => {
      alive = false;
      clearTimeout(timer);
      clearTimeout(wrapT);
      clearInterval(byeT);
      clearInterval(silT);
      clearInterval(hangup);
      clearTimeout(countT);
      clearInterval(cdT);
      pauseRef.current = () => {};
      appSub.remove();
      finish();
      stopMic();
      try {
        ws?.close();
      } catch {}
      // Stop the mic, then the speaker, then release the audio session, in that order. Nothing touches
      // the audio context after this point.
      const c = ctx;
      ctx = null;
      interruptRef.current = () => {};
      teardown = micStopped
        .then(() => c?.close())
        .catch(() => {})
        .then(() => AudioManager.setAudioSessionActivity(false))
        .then(
          () => {},
          () => {}
        );
    };
  }, [visible, attempt, sample]);

  async function minutesLeft() {
    const { data } = await supabase.rpc('my_voice_minutes').single();
    return Number((data as any)?.minutes_left) || 0;
  }
  // Start or resume the call only once the server shows the new minutes (the store webhook adds them a moment after purchase).
  async function waitForMinutes(before: number) {
    setBuying(true);
    try {
      for (let i = 0; i < 20; i++) {
        if ((await minutesLeft()) >= before + 1) {
          setPending(null);
          setLimit(null);
          setPaused(false);
          setAttempt((a) => a + 1);
          return;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      setPending(before);
    } finally {
      setBuying(false);
    }
  }
  async function buy() {
    setBuying(true);
    let before = 0,
      ok = false;
    try {
      before = await minutesLeft();
      ok = await buyMinutes(pack);
    } catch {
    } finally {
      setBuying(false);
    }
    if (ok) await waitForMinutes(before);
  }
  async function undo() {
    if (!saved) return;
    const id = saved.id;
    setSaved(null);
    await supabase.from('wellness_journal').delete().eq('id', id);
  }
  const status =
    phase === 'connecting'
      ? t('voice.calling')
      : phase === 'reconnecting'
        ? t('voice.reconnecting')
        : phase === 'processing'
          ? t('voice.processing')
          : phase === 'speaking'
            ? t('voice.speaking')
            : phase === 'saving'
              ? t('voice.saving')
              : phase === 'muted' || (phase === 'listening' && muted)
                ? t('voice.muted')
                : phase === 'listening'
                  ? t('voice.listening')
                  : phase === 'ended'
                    ? t('voice.ended')
                    : '';
  const compact = paused || left != null;
  const packPicker = (rich = false) => {
    const p = MINUTE_PACKS.find((x) => x.id === pack)!;
    return (
      <>
        <View style={st.packs}>
          {MINUTE_PACKS.map((p) => {
            const on = pack === p.id,
              best = p.minutes === 60;
            return (
              <TouchableOpacity
                key={p.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                disabled={buying || pending != null}
                accessibilityLabel={
                  t('voice.packA11y', { n: p.minutes, price: minutePrices[p.id] }) +
                  (best ? ', ' + t('voice.bestValue') : '')
                }
                onPress={() => setPack(p.id)}
                style={[st.pack, on && st.packOn, rich && on && st.packLift]}
              >
                {best ? (
                  <View style={st.best}>
                    <Text style={st.bestText}>{t('voice.bestValue')}</Text>
                  </View>
                ) : null}
                {rich && on ? (
                  <View style={st.check}>
                    <Ionicons name="checkmark" size={14} color="#fff" />
                  </View>
                ) : null}
                {rich ? (
                  <View style={[st.packIcon, { backgroundColor: PACK_LOOK[p.minutes]?.bg }]}>
                    <Ionicons
                      name={PACK_LOOK[p.minutes]?.icon as any}
                      size={22}
                      color={PACK_LOOK[p.minutes]?.color}
                    />
                  </View>
                ) : null}
                <Text style={st.packMin}>{p.minutes}</Text>
                <Text style={st.packUnit}>
                  {rich ? t('voice.minutesCaps') : t('voice.minutes')}
                </Text>
                {rich ? (
                  <Text style={st.packLabel}>{t(('voice.pack.' + p.minutes) as any)}</Text>
                ) : null}
                <Text style={st.packPrice}>{minutePrices[p.id]}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          disabled={buying}
          onPress={() => void (pending != null ? waitForMinutes(pending) : buy())}
          style={[st.buy, buying && { opacity: 0.6 }]}
        >
          {buying ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Ionicons name={pending != null ? 'refresh' : 'call'} size={20} color="#fff" />
          )}
          <Text style={st.buyText}>
            {buying
              ? t('voice.adding')
              : pending != null
                ? t('voice.checkMinutes')
                : t('voice.addPack', { n: p.minutes, price: minutePrices[pack] })}
          </Text>
        </TouchableOpacity>
      </>
    );
  };
  const scale = Animated.add(
    pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.09] }),
    audioLevel.interpolate({ inputRange: [0, 1], outputRange: [0, 0.06] })
  );
  if (car) return null;
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      {limit ? (
        <ScrollView
          style={{ backgroundColor: APP_THEME.primarySoft }}
          contentContainerStyle={st.outRoot}
        >
          <View style={st.outHero}>
            <SuperdotMascot id={companion} size={112} />
          </View>
          <View style={st.outBubble}>
            <View style={st.outTail} />
            <Text style={st.outBubbleText}>{t('voice.lovedTalks')}</Text>
          </View>
          <Text style={st.limitTitle} accessibilityRole="header">
            {t('voice.usedAll')}
          </Text>
          <View style={st.chip}>
            <Ionicons name="calendar-outline" size={15} color={APP_THEME.primary} />
            <Text style={st.chipText}>
              {t('voice.comeBack', {
                n: limit.cap,
                date: limit.resetsAt
                  ? new Date(limit.resetsAt).toLocaleDateString(locale(), {
                      month: 'short',
                      day: 'numeric',
                      timeZone: 'UTC',
                    })
                  : t('voice.nextMonth'),
              })}
            </Text>
          </View>
          <View style={{ height: 8 }} />
          {packPicker(true)}
          <Text style={st.note}>{t('voice.neverExpire')}</Text>
          {onTextChat || onDiary ? (
            <View style={st.freeBox}>
              <Text style={st.freeTitle}>{t('voice.freeAnytime')}</Text>
              <View style={st.freeRow}>
                {onTextChat ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={onTextChat}
                    style={st.freeTile}
                  >
                    <View style={[st.freeIcon, { backgroundColor: '#E6F6EE' }]}>
                      <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={19}
                        color={APP_THEME.primary}
                      />
                    </View>
                    <Text style={st.freeText}>{t('voice.textPal')}</Text>
                  </TouchableOpacity>
                ) : null}
                {onDiary ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={onDiary}
                    style={st.freeTile}
                  >
                    <View style={[st.freeIcon, { backgroundColor: '#FFF1DE' }]}>
                      <Ionicons name="book-outline" size={19} color="#E79A2E" />
                    </View>
                    <Text style={st.freeText}>{t('voice.writeDiary')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ) : null}
          <TouchableOpacity accessibilityRole="button" onPress={onClose}>
            <Text style={st.later}>{t('common.maybeLater')}</Text>
          </TouchableOpacity>
        </ScrollView>
      ) : (
        <View style={st.root}>
          {sample ? (
            <View style={st.sampleTag}>
              <Ionicons name="play-circle" size={22} color="#8A63D2" />
              <Text style={st.sampleTagText}>{t('voice.sampleCall')}</Text>
            </View>
          ) : null}
          <Text style={st.status} accessibilityLiveRegion="polite">
            {sample && phase !== 'connecting'
              ? sampleDone
                ? t('voice.sampleEnded')
                : t('voice.isTalking', { name: speaker })
              : paused
                ? t('voice.paused')
                : status}
          </Text>
          <TouchableOpacity
            activeOpacity={0.85}
            disabled={sample || phase !== 'speaking'}
            accessibilityRole="button"
            accessibilityLabel={t('voice.interrupt')}
            onPress={() => interruptRef.current()}
            style={[st.stage, compact && st.stageSmall]}
          >
            <Animated.View style={[st.ring, compact && st.ringSmall, { transform: [{ scale }] }]} />
            <ConnectingWave
              active={
                !paused &&
                !muted &&
                (phase === 'connecting' ||
                  phase === 'processing' ||
                  phase === 'reconnecting' ||
                  phase === 'speaking' ||
                  phase === 'saving')
              }
            />
          </TouchableOpacity>
          {compact ? null : (
            <Text style={[st.note, { opacity: phase === 'speaking' && !sample ? 1 : 0 }]}>
              {t('voice.tapJumpIn')}
            </Text>
          )}
          {paused ? (
            <View style={[st.turn, { alignSelf: 'stretch' }]}>
              <Text style={st.limitTitle} accessibilityRole="header">
                {t('voice.callPaused')}
              </Text>
              <View style={st.chip}>
                <Ionicons name="pause-circle" size={16} color={APP_THEME.muted} />
                <Text style={st.chipText}>{t('voice.noMinutesPaused')}</Text>
              </View>
              <Text style={st.limitBody}>
                {pending != null ? t('voice.purchaseDone') : t('voice.addFew')}
              </Text>
              {packPicker()}
            </View>
          ) : sampleDone ? (
            <View style={st.turn}>
              <Text style={st.limitTitle} accessibilityRole="header">
                {t('voice.yourTurn')}
              </Text>
              <Text style={st.limitBody}>
                {t('voice.talkAnytime', { name: palName || t('voice.yourPal') })}
              </Text>
            </View>
          ) : error ? (
            <Text style={st.error}>{error}</Text>
          ) : (
            <View style={{ alignItems: 'center' }}>
              {speaker ? <Text style={st.speaker}>{speaker}</Text> : null}
              <Text style={st.caption} numberOfLines={4}>
                {caption}
              </Text>
            </View>
          )}
          {left != null && !paused ? (
            <View style={{ alignItems: 'center', gap: 8 }}>
              <View
                style={st.timer}
                accessible
                accessibilityLiveRegion="polite"
                accessibilityLabel={t('voice.secondsLeft', { n: left })}
              >
                <Countdown n={left} />
                <Text style={st.timerText}>{t('voice.almostOut')}</Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => pauseRef.current()}
                style={st.pause}
              >
                <Ionicons name="pause" size={16} color={APP_THEME.primary} />
                <Text style={st.pauseText}>{t('voice.pauseAdd')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {saved ? (
            <View
              style={st.saved}
              accessible
              accessibilityLabel={t('voice.loggedA11y', { text: saved.summary })}
            >
              <Ionicons name="book" size={20} color="#8A63D2" />
              <View style={{ flex: 1 }}>
                <Text style={st.savedTitle}>
                  {sample ? t('voice.sampleDiary') : t('voice.logged')}
                </Text>
                <Text style={st.savedBody} numberOfLines={sample ? 3 : 2}>
                  {saved.summary}
                </Text>
              </View>
              {sample ? null : (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => void undo()}
                  style={st.undo}
                >
                  <Text style={st.undoText}>{t('common.undo')}</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : null}
          {sampleDone ? (
            <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: 6 }}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  showPaywall('reflections');
                }}
                style={st.buy}
              >
                <Ionicons name="sparkles" size={20} color="#fff" />
                <Text style={st.buyText}>{t('plus.get')}</Text>
              </TouchableOpacity>
              <View style={{ flexDirection: 'row', gap: 18 }}>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => setAttempt((a) => a + 1)}
                >
                  <Text style={st.later}>{t('voice.playAgain')}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" onPress={onClose}>
                  <Text style={st.later}>{t('common.maybeLater')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
          <View style={st.controls}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={muted ? t('voice.unmute') : t('voice.mute')}
              disabled={sample || (phase !== 'listening' && phase !== 'speaking')}
              onPress={() => setMuted((m) => !m)}
              style={[st.round, { backgroundColor: muted ? APP_THEME.ink : '#fff' }]}
            >
              <Ionicons
                name={muted ? 'mic-off' : 'mic'}
                size={28}
                color={muted ? '#fff' : APP_THEME.ink}
              />
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={t('voice.endCall')}
              onPress={onClose}
              style={[st.round, st.end]}
            >
              <Ionicons
                name="call"
                size={30}
                color="#fff"
                style={{ transform: [{ rotate: '135deg' }] }}
              />
            </TouchableOpacity>
          </View>
          <Text style={st.note}>{t('voice.notTherapist')}</Text>
        </View>
      )}
    </Modal>
  );
}
const TOPICS = [
  { e: '😮‍💨', k: 'voice.topic.rough' },
  { e: '😊', k: 'voice.topic.good' },
  { e: '😴', k: 'voice.topic.sleep' },
] as const;
// The pal is the call button: tap it, or a quick start, to call.
// Sound bars in the call circle; they move while the call connects and while the pal talks.
const WAVE = [0.45, 0.7, 1, 0.8, 0.55, 0.9, 0.6];
const PACK_LOOK: Record<number, { icon: string; bg: string; color: string }> = {
  10: { icon: 'timer-outline', bg: '#E6F6EE', color: APP_THEME.primary },
  30: { icon: 'chatbubble-outline', bg: '#D7F0E1', color: '#2E9E6E' },
  60: { icon: 'heart', bg: '#EFE8FA', color: '#8A63D2' },
};
// The last seconds of a low-minutes call; the ring empties as it counts down.
function Countdown({ n }: { n: number }) {
  const r = 12,
    c = 2 * Math.PI * r;
  return (
    <View style={st.tnum}>
      <Svg width={30} height={30} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={15} cy={15} r={r} stroke="#DDEFE4" strokeWidth={3} fill="none" />
        <Circle
          cx={15}
          cy={15}
          r={r}
          stroke={APP_THEME.primary}
          strokeWidth={3}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c}`}
          strokeDashoffset={c * (1 - n / 10)}
        />
      </Svg>
      <Text style={st.tnumText}>{n}</Text>
    </View>
  );
}
function ConnectingWave({ active }: { active: boolean }) {
  const reduce = useReduceMotion() || !active;
  const bars = useRef(WAVE.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    if (reduce) return;
    const loops = bars.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 110),
          Animated.timing(v, {
            toValue: 1,
            duration: 420,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(v, {
            toValue: 0,
            duration: 420,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.delay((WAVE.length - 1 - i) * 110),
        ])
      )
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [reduce]);
  return (
    <View
      accessible
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={wv.row}
    >
      {WAVE.map((h, i) => (
        <Animated.View
          key={i}
          style={[
            wv.bar,
            { height: 88 * h, opacity: 0.55 + 0.45 * h },
            reduce
              ? null
              : {
                  transform: [
                    { scaleY: bars[i].interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
                  ],
                },
          ]}
        />
      ))}
    </View>
  );
}
const wv = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 96 },
  bar: { width: 12, borderRadius: 6, backgroundColor: '#3AA9A1' },
});

export function VoicePalChip({ label }: { label?: string }) {
  const [palId, setPalId] = useState<VoicePalId>('maya'),
    [picking, setPicking] = useState(false);
  useEffect(() => {
    void loadVoicePal().then(setPalId);
  }, []);
  const pal = voicePal(palId),
    close = () => setPicking(false);
  const choose = (id: VoicePalId) => {
    setPalId(id);
    void saveVoicePal(id);
  };
  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={
          label
            ? t('voice.changeVoice', { name: pal.name })
            : t('voice.yourPalIs', { name: pal.name })
        }
        onPress={() => setPicking(true)}
        style={b.voice}
      >
        <Image source={pal.photo} style={b.chipPhoto} />
        <Text style={b.voiceText}>{label ? label + ' \u00B7 ' + pal.name : pal.name}</Text>
        <Ionicons name="chevron-forward" size={13} color="#2E8F64" />
      </TouchableOpacity>
      <Modal visible={picking} transparent animationType="slide" onRequestClose={close}>
        <TouchableOpacity activeOpacity={1} onPress={close} style={b.backdrop}>
          <SwipeSheet onClose={close}>
            <TouchableOpacity activeOpacity={1} style={b.sheet}>
              <View style={b.grab} />
              <Text style={b.sheetTitle}>{t('voice.pickPal')}</Text>
              <Text style={b.sheetSub}>{t('voice.tapHear')}</Text>
              <VoicePalGrid value={palId} onPick={choose} />
              <TouchableOpacity accessibilityRole="button" onPress={close} style={b.done}>
                <Text style={b.doneText}>{t('common.done')}</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </SwipeSheet>
        </TouchableOpacity>
      </Modal>
    </>
  );
}
export function BuddyCall({
  companion,
  name,
  onCall,
}: {
  companion: string;
  name?: string;
  onCall: (topic?: string) => void;
}) {
  const reduce = useReduceMotion();
  const p = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(
      Animated.timing(p, {
        toValue: 1,
        duration: 2200,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      })
    );
    a.start();
    return () => a.stop();
  }, [reduce]);
  const wave = {
    transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1.18] }) }],
    opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
  };
  return (
    <View style={b.wrap}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('voice.callPal')}
        activeOpacity={0.85}
        onPress={() => onCall()}
        style={b.stage}
      >
        <Animated.View
          style={[b.ring, { width: 260, height: 260, borderRadius: 130 }, reduce ? null : wave]}
        />
        <View
          style={[
            b.ring,
            { width: 250, height: 250, borderRadius: 125, borderColor: 'rgba(154,123,207,0.35)' },
          ]}
        />
        <View style={b.face}>
          <SuperdotMascot id={companion} size={160} />
        </View>
        <View style={b.say}>
          <Text style={b.sayText}>{t('voice.wannaTalk', { name: name ? ' ' + name : '' })}</Text>
        </View>
        <View style={b.tap}>
          <Ionicons name="call" size={18} color="#fff" />
          <Text style={b.tapText}>{t('voice.tapToCall')}</Text>
        </View>
      </TouchableOpacity>
      <VoicePalChip />
      <View style={b.quick}>
        {TOPICS.map((x) => {
          const l = t(x.k);
          return (
            <TouchableOpacity
              key={x.k}
              accessibilityRole="button"
              accessibilityLabel={t('voice.callAbout', { topic: l })}
              onPress={() => onCall(l)}
              style={b.q}
            >
              <Text style={b.qText}>
                {x.e} {l}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}
export function RoundButton({
  icon,
  label,
  tint,
  bg,
  a11y,
  onPress,
}: {
  icon: any;
  label: string;
  tint: string;
  bg: string;
  a11y: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={b.rb}
    >
      <View style={[b.rbc, { backgroundColor: bg, shadowColor: tint }]}>
        <Ionicons
          name={icon}
          size={26}
          color={bg === '#34B37E' || bg === '#2B1E45' ? '#fff' : tint}
        />
      </View>
      <Text style={[b.rbl, { color: tint }]}>{label}</Text>
    </TouchableOpacity>
  );
}
// Six buddies with a portrait each; tapping one picks it and plays its hello.
export function VoicePalGrid({
  value,
  onPick,
}: {
  value: VoicePalId;
  onPick: (id: VoicePalId) => void;
}) {
  const [playing, setPlaying] = useState<VoicePalId | null>(null);
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);
  const tap = async (p: VoicePal) => {
    stop.current();
    onPick(p.id);
    void Haptics.selectionAsync();
    setPlaying(p.id);
    stop.current = await playClip(p.hello[getLang()], () =>
      setPlaying((x) => (x === p.id ? null : x))
    );
  };
  return (
    <View style={g.grid}>
      {VOICE_PALS.map((p) => {
        const on = value === p.id,
          live = playing === p.id;
        return (
          <TouchableOpacity
            key={p.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={
              p.name +
              ', ' +
              t(('pal.vibe.' + p.id) as any) +
              ', ' +
              (p.gender === 'female' ? t('voice.femaleVoice') : t('voice.maleVoice'))
            }
            accessibilityHint={t('voice.pickHint')}
            onPress={() => void tap(p)}
            style={[g.card, { backgroundColor: p.tint }, on && g.on]}
          >
            <View>
              <Image source={p.photo} style={g.photo} />
              {on && (
                <View style={g.check}>
                  <Ionicons name="checkmark" size={13} color="#fff" />
                </View>
              )}
            </View>
            <Text style={g.name}>{p.name}</Text>
            <View style={g.vibeRow}>
              <Ionicons name={live ? 'volume-high' : 'play'} size={12} color="#5B6B63" />
              <Text style={g.vibe} numberOfLines={1}>
                {live ? t('voice.sayingHi') : t(('pal.vibe.' + p.id) as any)}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
const g = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  card: {
    width: '31.5%',
    alignItems: 'center',
    borderRadius: 22,
    paddingVertical: 12,
    paddingHorizontal: 6,
    gap: 4,
    borderWidth: 2.5,
    borderColor: 'transparent',
  },
  on: { borderColor: '#34B37E' },
  photo: { width: 72, height: 72, borderRadius: 36, borderWidth: 3, borderColor: '#fff' },
  check: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#34B37E',
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 16, fontWeight: '900', color: APP_THEME.ink },
  vibeRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  vibe: { fontSize: 12, fontWeight: '700', color: '#5B6B63' },
});
const b = StyleSheet.create({
  chipPhoto: { width: 22, height: 22, borderRadius: 11 },
  sheetSub: {
    fontSize: 13,
    fontWeight: '700',
    color: '#6B7C73',
    textAlign: 'center',
    marginTop: -8,
    marginBottom: 4,
  },
  done: {
    alignSelf: 'flex-end',
    backgroundColor: '#34B37E',
    borderRadius: 22,
    paddingHorizontal: 28,
    paddingVertical: 12,
    marginTop: 4,
  },
  doneText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  voice: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E4F6EA',
    borderRadius: 16,
    paddingLeft: 4,
    paddingRight: 11,
    paddingVertical: 4,
  },
  voiceText: { fontSize: 13, fontWeight: '800', color: '#2E8F64' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20,30,35,0.35)' },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    paddingBottom: 40,
    gap: 12,
  },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: '#DCE3E0' },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '900',
    color: APP_THEME.ink,
    textAlign: 'center',
    marginBottom: 4,
  },
  opt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    padding: 12,
    backgroundColor: '#F6F9F7',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  optOn: { borderColor: '#34B37E', backgroundColor: '#EEF9F2' },
  optIc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optText: { flex: 1, fontSize: 16, fontWeight: '900', color: APP_THEME.ink },
  play: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#34B37E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rb: { alignItems: 'center', gap: 4 },
  rbc: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 5 },
  },
  rbl: { fontSize: 11, fontWeight: '800' },
  wrap: { gap: 14 },
  stage: { height: 330, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  ring: { position: 'absolute', borderWidth: 2, borderColor: 'rgba(52,179,126,0.25)' },
  face: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: '#E4F6EA',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#34B37E',
    shadowOpacity: 0.25,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
  },
  say: {
    position: 'absolute',
    top: 6,
    left: 4,
    backgroundColor: '#fff',
    borderRadius: 18,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  sayText: { fontSize: 15, fontWeight: '800', color: APP_THEME.ink },
  tap: {
    position: 'absolute',
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#2B1E45',
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 12,
    shadowColor: '#2B1E45',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
  },
  tapText: { fontSize: 16, fontWeight: '900', color: '#fff' },
  quick: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  q: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#DCEBE2',
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  qText: { fontSize: 14, fontWeight: '800', color: APP_THEME.ink },
});
const st = StyleSheet.create({
  outRoot: {
    flexGrow: 1,
    alignItems: 'center',
    paddingTop: 70,
    paddingBottom: 40,
    paddingHorizontal: 22,
    gap: 12,
  },
  outHero: {
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 10,
    borderColor: '#D7F0E1',
    shadowColor: APP_THEME.primary,
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  outBubble: {
    backgroundColor: '#fff',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  outTail: {
    position: 'absolute',
    top: -7,
    alignSelf: 'center',
    width: 14,
    height: 14,
    backgroundColor: '#fff',
    transform: [{ rotate: '45deg' }],
  },
  outBubbleText: { fontSize: 15, fontWeight: '700', color: APP_THEME.ink },
  packLift: { transform: [{ translateY: -4 }] },
  check: {
    position: 'absolute',
    top: -9,
    right: -6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: APP_THEME.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  packIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  packLabel: { fontSize: 12, fontWeight: '800', color: APP_THEME.ink, marginTop: 4 },
  freeBox: { alignSelf: 'stretch', marginTop: 10, gap: 8 },
  freeTitle: { fontSize: 13, fontWeight: '800', color: APP_THEME.muted, marginLeft: 4 },
  freeRow: { flexDirection: 'row', gap: 10 },
  freeTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 12,
  },
  freeIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  freeText: { flex: 1, fontSize: 14, fontWeight: '800', color: APP_THEME.ink },
  limitTitle: { fontSize: 24, fontWeight: '900', color: APP_THEME.ink, textAlign: 'center' },
  limitBody: {
    fontSize: 15,
    lineHeight: 21,
    color: APP_THEME.muted,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  packs: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', marginTop: 6 },
  pack: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingVertical: 16,
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#2D4A3E',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  packOn: { borderColor: APP_THEME.primary, backgroundColor: '#F7FDF9' },
  best: {
    position: 'absolute',
    top: -10,
    backgroundColor: '#8A63D2',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  bestText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  packMin: { fontSize: 30, fontWeight: '900', color: APP_THEME.ink },
  packUnit: { fontSize: 12, fontWeight: '700', color: APP_THEME.muted },
  packPrice: { fontSize: 15, fontWeight: '900', color: APP_THEME.primary, marginTop: 6 },
  buy: {
    flexDirection: 'row',
    gap: 10,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: APP_THEME.primary,
    borderRadius: 28,
    paddingVertical: 16,
  },
  buyText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  later: { fontSize: 14, fontWeight: '800', color: APP_THEME.primary, padding: 6 },
  root: {
    flex: 1,
    backgroundColor: APP_THEME.primarySoft,
    alignItems: 'center',
    paddingTop: 90,
    paddingBottom: 40,
    paddingHorizontal: 24,
    gap: 18,
  },
  status: { fontSize: 15, fontWeight: '800', color: APP_THEME.primary, letterSpacing: 0.4 },
  stage: {
    width: 268,
    height: 268,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  ring: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: '#fff',
    opacity: 0.7,
  },
  stageSmall: { width: 192, height: 192 },
  ringSmall: { width: 160, height: 160, borderRadius: 80 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: { fontSize: 12, fontWeight: '800', color: APP_THEME.muted },
  timer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderRadius: 20,
    paddingVertical: 6,
    paddingLeft: 6,
    paddingRight: 14,
  },
  tnum: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  tnumText: { position: 'absolute', fontSize: 13, fontWeight: '900', color: APP_THEME.ink },
  timerText: { fontSize: 13, fontWeight: '700', color: APP_THEME.muted },
  pause: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: APP_THEME.primary,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  pauseText: { fontSize: 14, fontWeight: '900', color: APP_THEME.primary },
  caption: {
    fontSize: 18,
    lineHeight: 25,
    fontWeight: '700',
    color: APP_THEME.ink,
    textAlign: 'center',
    minHeight: 100,
  },
  error: { fontSize: 15, color: '#C2546B', textAlign: 'center', minHeight: 100 },
  sampleTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#F4EBFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginBottom: -8,
  },
  sampleTagText: { fontSize: 16, fontWeight: '900', color: '#8A63D2' },
  speaker: { fontSize: 13, fontWeight: '900', color: APP_THEME.primary, marginBottom: 4 },
  turn: { alignItems: 'center', gap: 8 },
  saved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F4EBFF',
    borderRadius: 18,
    padding: 12,
    alignSelf: 'stretch',
  },
  savedTitle: { fontSize: 14, fontWeight: '900', color: '#8A63D2' },
  savedBody: { fontSize: 12, color: APP_THEME.muted, marginTop: 2 },
  undo: { backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7 },
  undoText: { fontSize: 13, fontWeight: '800', color: '#8A63D2' },
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
    marginTop: 'auto',
    paddingHorizontal: 30,
  },
  round: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2D4A3E',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  end: { backgroundColor: '#E5484D' },
  note: { fontSize: 11, color: APP_THEME.muted, textAlign: 'center' },
});
