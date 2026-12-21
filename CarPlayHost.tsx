import { useEffect, useRef, useState } from 'react';
import { Image } from 'react-native';
import { supabase } from './supabase';
import { PlusProvider } from './PlusStore';
import VoiceFriend, {
  VOICE_PALS,
  loadVoicePal,
  saveVoicePal,
  voicePal,
  type VoicePalId,
} from './VoiceFriend';
import { loadLang, setLangSetting, t, useLang } from './i18n';
import {
  onCarPlayEvent,
  setCarPlayCall,
  setCarPlayConfig,
  type CarCallPhase,
} from './modules/car-play';

const LANGS = [
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
];

/** Runs while CarPlay is connected. The car screen is native; this runs the same call as the iPhone. */
export default function CarPlayHost() {
  return (
    <PlusProvider>
      <CarCall />
    </PlusProvider>
  );
}

function CarCall() {
  const lang = useLang();
  const [palId, setPalId] = useState<VoicePalId | null>(null);
  const [calling, setCalling] = useState(false);
  const [muted, setMuted] = useState(false);
  const callingRef = useRef(false),
    last = useRef<CarCallPhase>('idle');
  callingRef.current = calling;

  const report = (phase: CarCallPhase, message?: string) => {
    if (phase === last.current && phase !== 'error') return;
    last.current = phase;
    setCarPlayCall(phase, message);
    if (phase === 'ended' || phase === 'error') setCalling(false);
  };

  useEffect(() => {
    // The iPhone may have changed the language or pal since CarPlay connected.
    const start = async () => {
      if (callingRef.current) return;
      callingRef.current = true;
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        callingRef.current = false;
        last.current = 'idle';
        return report('error', t('carplay.signedOut'));
      }
      await loadLang();
      setPalId(await loadVoicePal());
      last.current = 'idle';
      setMuted(false);
      setCalling(true);
    };
    const sub = onCarPlayEvent((e) => {
      if (e.type === 'start') void start();
      else if (e.type === 'end') report('ended');
      else if (e.type === 'mute') setMuted(e.on);
      // Voice and language can't change during a call.
      else if (callingRef.current) return;
      else if (e.type === 'pal' && VOICE_PALS.some((p) => p.id === e.id)) {
        setPalId(e.id as VoicePalId);
        void saveVoicePal(e.id as VoicePalId);
      } else if (e.type === 'lang' && (e.id === 'en' || e.id === 'es')) void setLangSetting(e.id);
    });
    void (async () => {
      await loadLang();
      setPalId(await loadVoicePal());
    })();
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!palId) return;
    const name = voicePal(palId).name;
    setCarPlayConfig({
      palId,
      lang,
      pals: VOICE_PALS.map((p) => ({
        id: p.id,
        name: p.name,
        detail: t(('pal.vibe.' + p.id) as any),
        photo: Image.resolveAssetSource(p.photo)?.uri,
      })),
      langs: LANGS,
      strings: {
        talk: t('carplay.talk'),
        ready: t('carplay.ready'),
        mute: t('voice.mute'),
        unmute: t('voice.unmute'),
        voice: t('carplay.voice'),
        language: t('language.title'),
        connecting: t('carplay.calling', { name }),
        listening: t('carplay.listening'),
        processing: t('voice.processing'),
        speaking: t('carplay.speaking', { name }),
        muted: t('voice.muted'),
        reconnecting: t('voice.reconnecting'),
        saving: t('voice.saving'),
        ended: t('voice.ended'),
        end: t('carplay.end'),
        ok: t('carplay.ok'),
      },
    });
  }, [palId, lang]);

  return (
    <VoiceFriend
      car
      visible={calling}
      carMuted={muted}
      onClose={() => report('ended')}
      onCarState={(phase, message) => report(phase, message)}
    />
  );
}
