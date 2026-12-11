#!/usr/bin/env python3
"""Makes the pal hello previews and free sample calls for one language with Gemini TTS.
Usage: GEMINI_API_KEY=... python3 scripts/make-voice-clips.py es
Writes assets/voice/pals/<lang>/<pal>.m4a and assets/voice/samples/<lang>/<pal>.m4a, loudness-matched
to the English clips, and prints the sample-call line start times for VoiceFriend.tsx."""
import array, base64, json, math, os, re, subprocess, sys, tempfile, time, urllib.request

PALS = {'maya': ('Sulafat', 'f'), 'lily': ('Aoede', 'f'), 'grace': ('Vindemiatrix', 'f'),
        'leo': ('Achird', 'm'), 'sam': ('Umbriel', 'm'), 'max': ('Puck', 'm')}
# The caller in the sample call: a man for the women pals, a woman for the men pals.
CALLER = {'f': 'Iapetus', 'm': 'Kore'}
TEXT = {
 'es': {
  'code': 'es-US',
  'hello': {
   'maya': 'Hola, soy Maya. Estoy aquí para ti cuando quieras hablar.',
   'lily': '¡Hola, soy Lily! Cuéntame de tu día: lo bueno y lo complicado.',
   'grace': 'Hola, soy Grace. Respira despacio. Estoy aquí contigo.',
   'leo': 'Hola, soy Leo. Estoy aquí para ti. A ver, ¿cómo estás de verdad?',
   'sam': 'Hola, soy Sam. Sin prisa. Te escucho cuando quieras.',
   'max': '¡Hola, soy Max! Haya sido como haya sido tu día, hablemos.'},
  'sample': [
   ('pal', '¡Hola! Qué gusto que me llamaste. ¿Cómo estuvo tu día?'),
   ('you', 'La verdad, algo pesado. Mi jefe adelantó mi fecha de entrega y he tenido mucho estrés toda la tarde.'),
   ('pal', 'Uf, eso es mucho. ¿Qué es lo que más te pesa?'),
   ('you', 'Creo que me preocupa no terminar a tiempo.'),
   ('pal', 'Tiene sentido. ¿Quieres que lo agregue a tu diario, para que puedas verlo después?'),
   ('you', 'Sí, por favor.'),
   ('pal', 'Listo. Y quizás sal a caminar un rato esta noche. Te mereces un pequeño descanso.')]}}
MODEL = os.environ.get('GEMINI_TTS_MODEL', 'gemini-3.8-flash-tts')
ROOT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'voice')
GAP = 0.45

def tts(text, voice):
    # Text only: style prompts in front of the line sometimes get read out loud.
    body = {'contents': [{'parts': [{'text': text}]}], 'generationConfig': {'responseModalities': ['AUDIO'],
            'speechConfig': {'languageCode': t['code'], 'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': voice}}}}}
    for attempt in range(8):
        try:
            req = urllib.request.Request(f'https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent',
                  json.dumps(body).encode(), {'Content-Type': 'application/json', 'x-goog-api-key': os.environ['GEMINI_API_KEY']})
            d = json.load(urllib.request.urlopen(req, timeout=120))
            return base64.b64decode(d['candidates'][0]['content']['parts'][0]['inlineData']['data'])
        except Exception as e:
            print('retry', voice, e, file=sys.stderr); time.sleep(20 * (attempt + 1))
    raise SystemExit('TTS failed')

def cut_static(pcm,sr=24000):
    """Mutes the short static burst Gemini TTS can leave at the end of a line (a sudden loud blip before the trailing silence)."""
    a=array.array('h',pcm); w=sr//100; n=len(a)//w
    db=[]
    for i in range(n):
        s=a[i*w:(i+1)*w]; r=math.sqrt(sum(x*x for x in s)/w); db.append(20*math.log10(r/32768) if r else -120)
    ends=[k for k in range(1,n) if db[k]<-55 and db[k-1]>=-55 and all(d<-55 for d in db[k:k+30])]+[n]
    for e in ends:
        for k in range(max(2,e-20),e):
            if db[k]>-22 and min(db[k-2:k])<-35 and db[k]-min(db[k-2:k])>20 and any(d<-60 for d in db[k+2:e]):
                s=k*w; stop=len(a) if e==n else e*w
                for i in range(s,stop): a[i]=0
                for i in range(max(0,s-w),s): a[i]=int(a[i]*(s-i)/w)
                break
    return a.tobytes()

def trim(pcm):
    """Cuts leading/trailing silence from 24 kHz 16-bit mono PCM, keeping 0.1 s on each side."""
    cut = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.1'
    return subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', '-',
                           '-af', f'{cut},areverse,{cut},areverse', '-f', 's16le', '-'],
                          input=pcm, capture_output=True, check=True).stdout

def lufs(path):
    out = subprocess.run(['ffmpeg', '-nostats', '-i', path, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', out)[-1])

def encode(pcm, ref, dest):
    with tempfile.NamedTemporaryFile(suffix='.pcm', delete=False) as f: f.write(pcm)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', f.name,
                    '-af', f'loudnorm=I={lufs(ref)}:TP=-1.5:LRA=11', '-ar', '24000', '-ac', '1', '-c:a', 'aac', '-b:a', '64k', dest], check=True)
    os.unlink(f.name)

lang = sys.argv[1]; t = TEXT[lang]
only = sys.argv[2:] or list(PALS)
times = {}
for pal in only:
    voice, g = PALS[pal]
    encode(trim(cut_static(tts(t['hello'][pal], voice))), f'{ROOT}/pals/{pal}.m4a', f'{ROOT}/pals/{lang}/{pal}.m4a')
    pcm, marks = b'', []
    for who, line in t['sample']:
        clip = trim(cut_static(tts(line, voice if who == 'pal' else CALLER[g])))
        marks.append(round(len(pcm) / 48000, 2)); pcm += clip + b'\0' * int(GAP * 48000)
    encode(pcm, f'{ROOT}/samples/{pal}.m4a', f'{ROOT}/samples/{lang}/{pal}.m4a')
    times[pal] = {'times': marks, 'end': round(len(pcm) / 48000, 2)}
    print(pal, json.dumps(times[pal]), flush=True)
