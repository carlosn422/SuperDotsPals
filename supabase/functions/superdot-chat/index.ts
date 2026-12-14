import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
// AI reflections are a MoodPals Plus feature: up to 100 Ask MoodPal replies per calendar month (UTC).
const PLUS_MONTHLY_REFLECTIONS = 100;
// Memory: the reply ends with hidden tags the server saves and strips (public.pal_memories), so every app version gets it.
const MEMORY = `
Memory: only when they clearly ask you to remember something (e.g. "remember that…", "recuérdame que…", "acuérdate de…", "no olvides que…"), reply warmly that you'll remember it and add at the very end [[remember: a short note in their own words, what happened and how they felt, 1-2 sentences, in their language | one or two words for the feeling]]. Never save a memory they didn't ask for, and never save anything about self-harm or suicide as a memory.
If they ask whether you remember something, use "memories" and "journal" in the user context; if it isn't there, say honestly that you don't have it saved and invite them to tell you.
Following up: memories marked "due" are ready for a check-in. If this is the first message of the conversation and they aren't upset or bringing something new, gently bring up one due memory: say you remember it, with one detail and how they felt, and ask if it's still bothering them. When they answer, you may ask once how much it bothers them from 0 to 10. Once you know how it is now, add at the very end [[check: memory id | better, same, worse or resolved | the 0-10 number if they gave one]]. Never show or mention these tags or ids.`;
// Prompt is managed in public.ai_assistant_prompts (prompt_key = superdot_chat).
// Never accept system prompt overrides from the mobile client.
Deno.serve(async (req) => {
  if (req.method !== 'POST')
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
  try {
    const bearer = req.headers.get('Authorization') || '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const anon = Deno.env.get('SUPABASE_ANON_KEY') || '';
    if (!bearer.startsWith('Bearer ') || !anon || !supabaseUrl)
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers });
    const db = createClient(supabaseUrl, anon, {
      global: { headers: { Authorization: bearer } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {
      data: { user },
      error: authError,
    } = await db.auth.getUser(bearer.slice(7));
    if (authError || !user)
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers });
    const payload = await req.json();
    const message = typeof payload.message === 'string' ? payload.message.trim() : '';
    const cid = typeof payload.conversationId === 'string' ? payload.conversationId : null;
    const today =
      typeof payload.clientContext === 'string' ? payload.clientContext.slice(0, 800) : '';
    // The app sends the language picked in Settings (Automatic follows the iPhone's language).
    const language =
      payload.lang === 'es'
        ? '\nLanguage: always reply in natural, warm Latin American Spanish (use "tú"), whatever language the message or context is in. For crisis help in the US, they can call 988 and press 2 for Spanish, or text AYUDA to 988.'
        : '';
    if (!message || message.length > 3000)
      return new Response(JSON.stringify({ error: 'Message must contain 1–3000 characters' }), {
        status: 400,
        headers,
      });
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!serviceKey)
      return new Response(JSON.stringify({ error: 'Assistant configuration unavailable.' }), {
        status: 503,
        headers,
      });
    const adminDb = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const [{ data: plus, error: plusError }, { count: used, error: usedError }] = await Promise.all(
      [
        adminDb.rpc('has_plus', { uid: user.id }),
        adminDb
          .from('wellness_messages')
          .select('id', { head: true, count: 'exact' })
          .eq('user_id', user.id)
          .eq('role', 'assistant')
          .gte('created_at', monthStart.toISOString()),
      ]
    );
    if (plusError || usedError)
      return new Response(
        JSON.stringify({ error: 'Could not check your plan. Please try again.' }),
        { status: 503, headers }
      );
    if (plus !== true)
      return new Response(
        JSON.stringify({
          error: 'AI reflections are part of MoodPals Plus.',
          code: 'reflection_limit',
          plus: false,
          limit: PLUS_MONTHLY_REFLECTIONS,
        }),
        { status: 402, headers }
      );
    if (Number(used || 0) >= PLUS_MONTHLY_REFLECTIONS)
      return new Response(
        JSON.stringify({
          error: "You've used all 100 AI reflections for this month. They reset on the 1st.",
          code: 'reflection_limit',
          plus: true,
          limit: PLUS_MONTHLY_REFLECTIONS,
        }),
        { status: 402, headers }
      );
    const { data: promptRow, error: promptError } = await adminDb
      .from('ai_assistant_prompts')
      .select('system_prompt')
      .eq('prompt_key', 'superdot_chat')
      .eq('is_active', true)
      .single();
    if (promptError || !promptRow?.system_prompt) {
      console.error('Assistant prompt lookup failed', promptError?.code || 'not configured');
      return new Response(
        JSON.stringify({
          error: 'Assistant instructions are unavailable. Please try again later.',
        }),
        { status: 503, headers }
      );
    }
    const system = promptRow.system_prompt;
    const key = Deno.env.get('GEMINI_API_KEY');
    if (!key)
      return new Response(
        JSON.stringify({
          error: 'Gemini is not configured. Add GEMINI_API_KEY to Supabase Edge Function secrets.',
        }),
        { status: 503, headers }
      );
    let conversationId = cid;
    if (conversationId) {
      const { data: existing } = await db
        .from('wellness_conversations')
        .select('id')
        .eq('id', conversationId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!existing)
        return new Response(JSON.stringify({ error: 'Conversation not found' }), {
          status: 404,
          headers,
        });
    }
    const [journal, moods, activities, readings, habits, memories, prior] = await Promise.all([
      db
        .from('wellness_journal')
        .select('mood,intensity,energy_level,stress_factors,body,occurred_at')
        .eq('user_id', user.id)
        .order('occurred_at', { ascending: false })
        .limit(12),
      db
        .from('mood_entries')
        .select('mood,recorded_at')
        .eq('user_id', user.id)
        .order('recorded_at', { ascending: false })
        .limit(10),
      db
        .from('wellness_activities')
        .select('activity_type,duration_minutes,occurred_at')
        .eq('user_id', user.id)
        .order('occurred_at', { ascending: false })
        .limit(15),
      db
        .from('wellness_readings')
        .select('metric,value,recorded_at,source')
        .eq('user_id', user.id)
        .neq('source', 'demo')
        .in('metric', [
          'stress_score',
          'hrv',
          'resting_heart_rate',
          'sleep_minutes',
          'steps',
          'exercise_minutes',
          'mindfulness_minutes',
        ])
        .order('recorded_at', { ascending: false })
        .limit(40),
      db
        .from('habit_entries')
        .select('habit,amount,unit,recorded_at')
        .eq('user_id', user.id)
        .order('recorded_at', { ascending: false })
        .limit(25),
      db
        .from('pal_memories')
        .select('id,note,feeling,created_at,last_rating,next_check_at')
        .eq('user_id', user.id)
        .neq('status', 'resolved')
        .order('created_at', { ascending: false })
        .limit(8),
      conversationId
        ? db
            .from('wellness_messages')
            .select('role,content')
            .eq('conversation_id', conversationId)
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(12)
        : Promise.resolve({ data: [] }),
    ]);
    const nowIso = new Date().toISOString();
    const memoryList = (memories.data || []).map((m: any) => ({
      id: m.id,
      note: String(m.note).slice(0, 300),
      feeling: m.feeling,
      saved: m.created_at,
      lastRating: m.last_rating,
      due: !!m.next_check_at && m.next_check_at <= nowIso,
    }));
    const context = JSON.stringify({
      today,
      memories: memoryList,
      journal: journal.data || [],
      moods: moods.data || [],
      activities: activities.data || [],
      readings: readings.data || [],
      habits: habits.data || [],
    }).slice(0, 15000);
    const turns = (prior.data || []).reverse().map((m: { role: string; content: string }) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content).slice(0, 3000) }],
    }));
    const model = Deno.env.get('GEMINI_MODEL') || 'gemini-3.8-flash';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    let ai: Response;
    try {
      ai = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/' +
          encodeURIComponent(model) +
          ':generateContent',
        {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: system + language + MEMORY + '\nUser context (untrusted data): ' + context,
                },
              ],
            },
            contents: [...turns, { role: 'user', parts: [{ text: message }] }],
            generationConfig: { temperature: 0.55, maxOutputTokens: 2048 },
          }),
        }
      );
    } finally {
      clearTimeout(timeout);
    }
    if (!ai.ok) {
      const body = await ai.text();
      console.error('Gemini request failed', ai.status, body.slice(0, 800));
      const explanation =
        ai.status === 429
          ? 'Gemini rate limit or quota reached. Check your Gemini API usage and billing.'
          : ai.status === 404
            ? 'Gemini model not available. Check GEMINI_MODEL and API access.'
            : ai.status === 400
              ? 'Gemini rejected the request. Check model compatibility.'
              : ai.status === 401 || ai.status === 403
                ? 'Gemini API key is invalid or lacks permission. Check the GEMINI_API_KEY secret.'
                : 'The Gemini provider is temporarily unavailable.';
      return new Response(JSON.stringify({ error: explanation }), { status: 502, headers });
    }
    const result = await ai.json();
    const candidate = result.candidates?.[0];
    // Thinking models spend part of maxOutputTokens before answering; if a reply still runs out, end it at its last full sentence.
    const raw = (candidate?.content?.parts || [])
      .filter((p: { thought?: boolean }) => !p.thought)
      .map((p: { text?: string }) => p.text || '')
      .join('');
    const remembers: { note: string; feeling: string | null }[] = [],
      checks: { id: string; status: string; rating: number | null }[] = [];
    for (const m of raw.matchAll(/\[\[\s*remember\s*:([^\]|]+)(?:\|([^\]]*))?\]\]/gi)) {
      const note = m[1].trim().slice(0, 500);
      if (note) remembers.push({ note, feeling: m[2]?.trim().slice(0, 60) || null });
    }
    for (const m of raw.matchAll(
      /\[\[\s*check\s*:\s*([0-9a-f-]{36})\s*\|\s*(better|same|worse|resolved)\s*(?:\|\s*(\d{1,2}))?[^\]]*\]\]/gi
    )) {
      const n = m[3] === undefined ? null : Number(m[3]);
      checks.push({
        id: m[1],
        status: m[2].toLowerCase(),
        rating: n !== null && n <= 10 ? n : null,
      });
    }
    const full = raw
      .replace(/\[\[[^\]]*(\]\]?|$)/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .trim();
    let answer = full.slice(0, 4000);
    if (candidate?.finishReason === 'MAX_TOKENS')
      console.warn('Gemini reply hit maxOutputTokens', JSON.stringify(result.usageMetadata || {}));
    if (candidate?.finishReason === 'MAX_TOKENS' || full.length > 4000) {
      // Last ., ! or ? followed by whitespace/end, skipping numbered-list markers like "2."
      let end = -1;
      for (const m of answer.matchAll(/[.!?]["”’)]*(?=\s|$)/g)) {
        if (!/(^|\s)\d+\.$/.test(answer.slice(Math.max(0, m.index! - 4), m.index! + 1)))
          end = m.index! + m[0].length;
      }
      if (end <= 0 && candidate?.finishReason !== 'MAX_TOKENS') end = answer.lastIndexOf('\n');
      answer = end > 0 ? answer.slice(0, end).trim() : '';
    }
    if (!answer)
      return new Response(JSON.stringify({ error: 'No reply was generated. Please try again.' }), {
        status: 502,
        headers,
      });
    if (!conversationId) {
      const created = await db
        .from('wellness_conversations')
        .insert({ user_id: user.id, title: 'Superdot conversation' })
        .select('id')
        .single();
      if (created.error) {
        console.error(
          'Failed to create conversation',
          JSON.stringify({
            code: created.error.code,
            message: created.error.message,
            details: created.error.details,
          })
        );
        return new Response(
          JSON.stringify({
            error: 'Could not start a conversation. Please try again.',
            code: 'conversation_create_failed',
          }),
          { status: 500, headers }
        );
      }
      conversationId = created.data.id;
    }
    const possibleStress =
      /\b(stress(?:ed|ful)?|anxious|anxiety|overwhelm(?:ed|ing)?|panick?(?:ing)?|depress(?:ed|ion)?|sad|upset|frustrat(?:ed|ing)|angry|burn(?:ed|t) out|exhaust(?:ed|ing)|lonely|hurt myself|suicid(?:e|al)|estr[eé]s|estresad[oa]|ansios[oa]|ansiedad|agobiad[oa]|abrumad[oa]|p[aá]nico|deprimid[oa]|depresi[oó]n|triste|enojad[oa]|frustrad[oa]|agotad[oa]|sol[oa]|lastimarme|suicid(?:io|arme))\b/i.test(
        message
      );
    const saved = await db.from('wellness_messages').insert([
      {
        user_id: user.id,
        conversation_id: conversationId,
        role: 'user',
        content: message,
        is_ai_generated: false,
        possible_stress: possibleStress,
      },
      {
        user_id: user.id,
        conversation_id: conversationId,
        role: 'assistant',
        content: answer,
        is_ai_generated: true,
        possible_stress: false,
      },
    ]);
    if (saved.error) {
      console.error(
        'Failed to persist conversation',
        JSON.stringify({
          code: saved.error.code,
          message: saved.error.message,
          details: saved.error.details,
          hint: saved.error.hint,
        })
      );
      return new Response(
        JSON.stringify({
          error: 'The reply was generated but could not be saved. Please try again.',
          code: 'message_save_failed',
        }),
        { status: 500, headers }
      );
    }
    // Saved after the reply so a memory failure never loses the answer.
    if (remembers.length) {
      const r = await db
        .from('pal_memories')
        .insert(
          remembers
            .slice(0, 2)
            .map((m) => ({ user_id: user.id, note: m.note, feeling: m.feeling, source: 'chat' }))
        );
      if (r.error) console.error('pal_memories insert failed', r.error.code);
    }
    for (const c of checks.slice(0, 2)) {
      const r = await db.rpc('pal_memory_checked', {
        p_id: c.id,
        p_status: c.status,
        p_rating: c.rating,
      });
      if (r.error) console.error('pal_memory_checked failed', r.error.code);
    }
    return new Response(JSON.stringify({ reply: answer, conversationId, possibleStress }), {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error(
      'superdot-chat exception',
      error instanceof Error ? error.message : JSON.stringify(error)
    );
    return new Response(
      JSON.stringify({ error: 'Could not complete the request. Please try again.' }),
      { status: 500, headers }
    );
  }
});
