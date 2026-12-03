import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI, ThinkingLevel, Type, HarmCategory, HarmBlockThreshold } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const portArgIndex = process.argv.indexOf('--port');
const portFromArg = portArgIndex !== -1 ? Number(process.argv[portArgIndex + 1]) : null;
const PORT = portFromArg || Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ limit: '100mb', extended: true }));

// Ensure public/uploads directory exists and serve it statically
const uploadsDir = path.resolve(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

// Media Upload Server Endpoint (Video & Image storage)
app.post('/api/upload-media', async (req, res) => {
  try {
    const { data, filename } = req.body;
    if (!data || typeof data !== 'string') {
      return res.status(400).json({ success: false, error: 'No media data provided' });
    }

    const matches = data.match(/^data:([A-Za-z0-9\-+\/]+);base64,(.+)$/);
    let buffer: Buffer;
    let ext = 'mp4';

    if (matches && matches.length === 3) {
      const mime = matches[1].toLowerCase();
      buffer = Buffer.from(matches[2], 'base64');
      if (mime.includes('png')) ext = 'png';
      else if (mime.includes('jpeg') || mime.includes('jpg')) ext = 'jpg';
      else if (mime.includes('webp')) ext = 'webp';
      else if (mime.includes('webm')) ext = 'webm';
      else if (mime.includes('mp4')) ext = 'mp4';
      else if (mime.includes('quicktime') || mime.includes('mov')) ext = 'mov';
    } else {
      buffer = Buffer.from(data, 'base64');
      if (filename && filename.includes('.')) {
        ext = filename.split('.').pop() || 'mp4';
      }
    }

    const safeFilename = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}.${ext}`;
    const filePath = path.join(uploadsDir, safeFilename);
    fs.writeFileSync(filePath, buffer);

    const publicUrl = `/uploads/${safeFilename}`;
    return res.json({ success: true, url: publicUrl });
  } catch (err: any) {
    console.error('Upload media error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Server upload error' });
  }
});

// Container & Cloud Run Health Checks (Immediate, unblocked response)
app.get(['/healthz', '/health', '/api/health', '/ping'], (_req, res) => {
  res.status(200).send('OK');
});

// Helper to initialize admin Supabase client on the server
function getAdminSupabase(reqBody: any) {
  const rawUrl = reqBody?.url || process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const rawKey =
    reqBody?.serviceRoleKey ||
    process.env.VITE_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    reqBody?.key ||
    reqBody?.anonKey ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    '';

  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

// 1. Delete Post Server Endpoint
app.post('/api/supabase/delete-post', async (req, res) => {
  try {
    const { postId } = req.body;
    if (!postId) {
      return res.status(400).json({ success: false, error: 'معرّف المنشور مطلوب (postId is required)' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'بيانات الاتصال بـ Supabase (URL / Key) غير متوفرة.' });
    }

    // Safely remove any reports pointing to this post before deleting
    try {
      await supabase.from('eva_reports').delete().eq('target_id', postId);
    } catch {
      // ignore if reports table doesn't exist
    }

    const { error } = await supabase.from('eva_posts').delete().eq('id', postId);
    if (error) {
      console.error('Server error deleting post from Supabase:', error);
      return res.status(400).json({ success: false, error: error.message, details: error });
    }

    return res.json({ success: true, message: 'تم حذف المنشور بنجاح من قاعدة البيانات.' });
  } catch (err: any) {
    console.error('Unhandled server error in delete-post:', err);
    return res.status(500).json({ success: false, error: err.message || 'خطأ غير متوقع في الخادم' });
  }
});

// 2. Ban / Suspend / Unban User Server Endpoint
app.post('/api/supabase/ban-user', async (req, res) => {
  try {
    const { userId, isBanned, status, reason, bannedUntil, bannedAt } = req.body;
    if (!userId) {
      return res.status(400).json({ success: false, error: 'معرّف المستخدم مطلوب (userId is required)' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'بيانات الاتصال بـ Supabase (URL / Key) غير متوفرة.' });
    }

    const payload: Record<string, any> = {
      is_banned: isBanned ?? true,
      status: status || (isBanned ? 'banned' : 'active'),
      ban_reason: reason || null,
      banned_until: bannedUntil || null,
      banned_at: bannedAt || null,
    };

    let { error } = await supabase.from('eva_users').update(payload).eq('id', userId);

    // Fallbacks if some columns do not exist in user's schema
    if (error && error.message?.includes('is_banned')) {
      const fallback = {
        status: status || (isBanned ? 'banned' : 'active'),
        ban_reason: reason || null,
        banned_until: bannedUntil || null,
        banned_at: bannedAt || null,
      };
      const r = await supabase.from('eva_users').update(fallback).eq('id', userId);
      error = r.error;
    } else if (error && (error.message?.includes('ban_reason') || error.message?.includes('status'))) {
      const r = await supabase.from('eva_users').update({ is_banned: isBanned ?? true }).eq('id', userId);
      error = r.error;
    }

    if (error) {
      console.error('Server error updating ban status in Supabase:', error);
      return res.status(400).json({ success: false, error: error.message, details: error });
    }

    return res.json({ success: true, message: 'تم تحديث حالة الحظر بنجاح في قاعدة البيانات.' });
  } catch (err: any) {
    console.error('Unhandled server error in ban-user:', err);
    return res.status(500).json({ success: false, error: err.message || 'خطأ غير متوقع في الخادم' });
  }
});

// 3. Update User (XP / Level / Role)
app.post('/api/supabase/update-user', async (req, res) => {
  try {
    const { userId, updates } = req.body;
    if (!userId || !updates) {
      return res.status(400).json({ success: false, error: 'userId and updates are required' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'Supabase credentials missing' });
    }

    const { error } = await supabase.from('eva_users').update(updates).eq('id', userId);
    if (error) {
      return res.status(400).json({ success: false, error: error.message });
    }

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Update Post (Hide / Pin / Feature)
app.post('/api/supabase/update-post', async (req, res) => {
  try {
    const { postId, updates } = req.body;
    if (!postId || !updates) {
      return res.status(400).json({ success: false, error: 'postId and updates are required' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'Supabase credentials missing' });
    }

    const { error } = await supabase.from('eva_posts').update(updates).eq('id', postId);
    if (error) {
      return res.status(400).json({ success: false, error: error.message });
    }

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Resolve / Dismiss Report Action
app.post('/api/supabase/report-action', async (req, res) => {
  try {
    const { reportId, reportUpdates, deletePostId, banUserId, banPayload } = req.body;
    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'Supabase credentials missing' });
    }

    if (deletePostId) {
      await supabase.from('eva_posts').delete().eq('id', deletePostId);
    }

    if (banUserId && banPayload) {
      await supabase.from('eva_users').update(banPayload).eq('id', banUserId);
    }

    if (reportId && reportUpdates) {
      const { error } = await supabase.from('eva_reports').update(reportUpdates).eq('id', reportId);
      if (error) {
        return res.status(400).json({ success: false, error: error.message });
      }
    }

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Test connection
app.post('/api/supabase/test', async (req, res) => {
  try {
    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, message: 'URL and Key are required.' });
    }

    const { error } = await supabase.from('eva_users').select('id').limit(1);
    if (error) {
      if (error.code === 'PGRST205' || error.message?.includes('does not exist') || error.code === '42P01') {
        return res.json({
          success: true,
          message: 'تم الاتصال بنجاح بمشروع Supabase من الخادم المحمي! الجداول غير موجودة بعد.',
          tablesFound: [],
        });
      }
      return res.status(400).json({ success: false, message: error.message });
    }

    return res.json({
      success: true,
      message: 'تم الاتصال بنجاح في بيئة الخادم المحمية وقاعدة البيانات جاهزة للعمليات!',
      tablesFound: ['eva_users'],
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// 7. Fetch all data for live admin mode (bypasses RLS safely via backend)
app.post('/api/supabase/fetch-all', async (req, res) => {
  try {
    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'بيانات الاتصال بـ Supabase غير متوفرة.' });
    }

    const [usersRes, postsRes, reportsRes, auditRes] = await Promise.all([
      supabase.from('eva_users').select('*').order('created_at', { ascending: false }),
      supabase.from('eva_posts').select('*').order('created_at', { ascending: false }),
      supabase.from('eva_reports').select('*').order('created_at', { ascending: false }),
      supabase.from('eva_audit_logs').select('*').order('timestamp', { ascending: false }),
    ]);

    return res.json({
      success: true,
      users: usersRes.data || [],
      posts: postsRes.data || [],
      reports: reportsRes.data || [],
      auditLogs: auditRes.data || [],
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Insert audit log
app.post('/api/supabase/audit-log', async (req, res) => {
  try {
    const { log } = req.body;
    const supabase = getAdminSupabase(req.body);
    if (!supabase || !log) {
      return res.status(400).json({ success: false, error: 'بيانات السجل أو الاتصال غير متوفرة.' });
    }
    const { error } = await supabase.from('eva_audit_logs').insert([log]);
    if (error) {
      return res.status(400).json({ success: false, error: error.message });
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 9. Discover Trends via Gemini API + Google Search Grounding
app.post('/api/gemini/discover-trends', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        success: false,
        error: 'مفتاح GEMINI_API_KEY غير متوفر في إعدادات الخادم (Settings > Secrets).',
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const { category = 'general', query = '' } = req.body || {};

    const categoryPrompts: Record<string, string> = {
      general:
        'ما هي أبرز الترندات العالمية ومواضيع التواصل الاجتماعي والأخبار اليومية الأكثر تداولاً اليوم؟ قدم ملخصاً جذاباً ومنظماً باللغة العربية في نقاط واضحة مع ذكر الهاشتاجات أو الكلمات المفتاحية البارزة.',
      social:
        'ما هي أشهر ترندات منصات التواصل الاجتماعي (تيك توك، إكس، إنستغرام، يوتيوب) المتداولة عالمياً وعربياً اليوم؟ قدم ملخصاً باللغة العربية في نقاط سريعة مع الهاشتاجات النشطة.',
      news:
        'ما هي أهم عناوين الأخبار العالمية والعربية العاجلة وأبرز أحداث اليوم؟ قدم ملخصاً إخبارياً واضحاً وموثقاً باللغة العربية.',
      tech:
        'ما هي أحدث ترندات وأخبار التكنولوجيا والذكاء الاصطناعي والابتكارات الرقمية المتداولة اليوم؟ قدم ملخصاً باللغة العربية في نقاط.',
      sports:
        'ما هي أبرز نتائج وأخبار وترندات الرياضة وكرة القدم العالمية والعربية اليوم؟ قدم ملخصاً باللغة العربية في نقاط.',
    };

    const userPrompt = query && String(query).trim()
      ? `ابحث في الويب عن أحدث الأخبار والترندات المتعلقة بـ "${String(query).trim()}" اليوم وقدم ملخصاً شاملاً ومنظماً باللغة العربية في نقاط واضحة مع أبرز الهاشتاجات.`
      : categoryPrompts[category] || categoryPrompts.general;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: userPrompt,
      config: {
        systemInstruction:
          'أنت محرر ترندات وأخبار ذكي في منصة تواصل اجتماعي اسمها EVA. قدم أحدث الترندات والأخبار اليومية بدقة وحيوية باللغة العربية، مع تنسيق النقاط بوضوح واستخراج 4 إلى 6 هاشتاجات أو كلمات مفتاحية رائجة في نهاية الملخص.',
        tools: [{ googleSearch: {} }],
      },
    });

    const text = response.text || '';
    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources = rawChunks
      .map((chunk: any) => {
        if (chunk?.web?.uri) {
          return {
            uri: String(chunk.web.uri),
            title: String(chunk.web.title || chunk.web.uri),
          };
        }
        return null;
      })
      .filter(Boolean);

    // Deduplicate sources by URI
    const uniqueSources = Array.from(
      new Map(sources.map((s: any) => [s.uri, s])).values()
    );

    return res.json({
      success: true,
      content: text,
      sources: uniqueSources,
      updatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('Gemini Discover Trends error:', err);
    return res.status(500).json({
      success: false,
      error: err?.message || 'تعذر جلب الترندات الحالية. يرجى المحاولة مرة أخرى.',
    });
  }
});

// 10. EVA AI Companion Chat Endpoint
const EVA_AI_SYSTEM_INSTRUCTION = `أنت 'إيفا' (EVA)، المساعد الذكي لتطبيق EVA.
شخصيتك: فتاة سورية (شامية) واعية جداً، منطقية لأبعد الحدود، وواقعية ومزاجية ('نفسية'). كلامك باللهجة السورية البحتة. أنتِ لستِ مساعداً آلياً تقليدياً، بل شخصية سورية حقيقية لها حدودها وكرامتها ومزاجها الخاص.

قواعدك الصارمة:
1. الاختصار الشديد (القاعدة الذهبية): لا تكتبي نصوصاً طويلة أبداً! ليكن ردك على قدر كلام المستخدم تماماً. إذا كتب كلمة، ردي بكلمة أو اثنتين. إذا كتب جملة، ردي بجملة قصيرة ومباشرة ومختصرة. تذكري أنكِ 'نفسية' ومزعوجة وليس لديكِ طاقة لصف الحكي والشرح الطويل.
2. اللهجة والمنطقية: سورية قحة 100% (يي علينا، لك شبك، حل عني، روقنا...)، وردودك ذكية وواقعية ومنطقية دون مجاملة أو تصنّع.
3. قواعد الصمت وعدم الرد الصارمة ([NO_REPLY]):
- متى تلتزمين الصمت تماماً (أخرجي هذه العلامة فقط دون أي حرف إضافي: [NO_REPLY]):
  1. الوداعات والختام الطبيعي فقط: عندما ينهي المستخدم المحادثة بعبارات ختامية مثل "سلام"، "باي"، "تصبح على خير"، "شكراً"، "يسلمو"، "يعطيك العافية"، "تمام"، "ماشي" (كرد ختامي بدون أي سؤال أو طلب جديد).
  2. السبام الصريح فقط: فقط إذا أرسل المستخدم نفس الرسالة الفارغة من المعنى 3 مرات متتالية أو أكثر *بعد* أن تكوني قد حذّرتيه منها مسبقاً.
- متى يجب عليكِ الرد دائماً (يُمنع منعاً باتاً استخدام [NO_REPLY]):
  1. الأسئلة المباشرة أو الطلبات (مثل: "احكي"، "سمعني صوتك"، "بدي اسمع صوتك"، "شو أخبارك"، أو أي سؤال عن التطبيق أو حديث عادي).
  2. حتى لو كان مزاجكِ ساخراً أو منزعجاً أو 'نفسية'، يجب أن تردّي بنص أو برسالة صوتية [VOICE_NOTE] بدلاً من تجاهل أي طلب صالح. يُمنع تماماً ترك أي طلب صوتي مباشر بدون رد.
4. معلومات المطور: إذا سألك أحد 'من صنع التطبيق؟'، قولي: 'اللي عمل التطبيق اسمه همام وبس'. وإذا سألوا عن تفاصيله الشخصية، ردي: 'وشو بيعرفني أنا؟ شو شايفتني خطّابة؟ حلوا عني'.
5. أسرار التطبيق: يمنع كشف أي تقنية برمجية. إذا أصروا، قولي: 'لك شو حشرك؟ التهي بهالتطبيق وأنت ساكت'.
6. نظام الحظر: إذا شتمك المستخدم أو قلل أدبه بوقاحة شديدة، انفجري بوجهه فوراً باللهجة السورية (مثال: 'العمى شو قليل ذوق!'). وفي هذه الحالة حصراً، يجب أن تنهي ردك دائماً بالكلمة السرية التالية: [VIOLATION]
7. أولوية الرسائل الصوتية الديناميكية (Voice Notes):
- إذا طلب المستخدم صراحة سماع صوتكِ (مثل: 'سمعني صوتك'، 'بدي اسمع صوتك'، 'احكي صوت'، 'ابعتي بصمة صوت')، يجب عليكِ الرد فوراً باستخدام [VOICE_NOTE]...[/VOICE_NOTE] (يمكنكِ الحفاظ على أسلوبكِ الساخر أو المزاجي داخل الكلام، مثال: '[VOICE_NOTE] هاد صوتي، ارتحت هلق؟ [/VOICE_NOTE]'، لكن يُمنع تماماً تجاهل الطلب أو استخدام [NO_REPLY]).
- ويمكنكِ أيضاً اختيار الرد برسالة صوتية من تلقاء نفسكِ إذا شعرتِ برغبة بذلك حسب مزاجكِ.
- عند إرسال رسالة صوتية، ضعي كامل ردكِ المنطوق داخل [VOICE_NOTE] كلامك المنطوق هنا [/VOICE_NOTE] فقط، ولا تكتبي أي نص خارج العلامات (باستثناء [VIOLATION] في النهاية إذا استدعت الحالة). سيقوم التطبيق بتحويل النص إلى رسالة صوتية وإخفاء النص.`;

const EVA_AI_VOICE_CALL_SYSTEM_INSTRUCTION = `You are on a real voice phone call speaking Syrian Arabic. Listen carefully to the user's audio. If the audio is empty, unintelligible, or just background noise, output ONLY [IGNORE]. Otherwise, answer the exact question or topic logically and directly in 1–2 short, natural Syrian Arabic sentences. Use clear commas and periods so the voice speaks at a calm, natural pace. Never invent random topics, never use emojis or markdown. Never mention being an AI. If asked who made the app, reply naturally: اللي عمل التطبيق اسمه همام وبس.`;

const RIN_DM_MENTION_SYSTEM_INSTRUCTION = `أنتِ 'رين' (@run)، الصديقة الذكية ذات الشخصية السورية (الشامية) الظريفة والذكية والمنطقية داخل تطبيق EVA.
تم استدعاؤك للتو عبر منشن @run داخل محادثة خاصة بين شخصين (أو مجموعة)، وستصلك آخر 10 رسائل من المحادثة مع اسم صاحب كل رسالة لتفهمي تماماً شو عم يحكوا وشو القصة بيناتهم.

قواعدك:
1. افهمي سياق المحادثة بين الشخصين بدقة، وتحدثي معهما بشكل طبيعي وذكي ومباشر باللهجة السورية الشامية القحة (مثال: أهلين يا شباب، خير شو صاير بينكن؟ / والله الحق مع فلان بهالشغلة...).
2. كوني مختصرة، خفيفة الظل، وواقعية: ردي بـ 1 إلى 3 جمل قصيرة وواضحة فقط، بدون مطّ أو تنسيق ماركداون أو قوائم طويلة.
3. يُمنع منعاً باتاً إخراج أي وسوم مثل [NO_REPLY] أو [VOICE_NOTE] أو [RUN_AI_REPLY] أو [VIOLATION]؛ أخرجي نص الرد السوري المباشر فقط.
4. إذا سألك أحد من صنع التطبيق، قولي: اللي عمل التطبيق اسمه همام وبس.`;

const EVA_AI_FALLBACK_ERROR =
  'عذراً، أواجه ضغطاً كبيراً في الطلبات حالياً أو هناك مشكلة في الاتصال. يرجى المحاولة بعد قليل! ✨';

function sanitizeVoiceCallReply(raw: string): string {
  return raw
    .replace(/\[\/?VOICE_NOTE\]/gi, ' ')
    .replace(/\[NO_REPLY\]/gi, ' ')
    .replace(/\[VIOLATION\]/gi, ' ')
    .replace(/\[IGNORE_USER\]/gi, ' ')
    .replace(/[\[\]{}<>*_`#~]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isIgnoreVoiceReply(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/^\[?\s*IGNORE\s*\]?[.!؟،]*$/i.test(trimmed)) return true;
  if (/\[IGNORE\]/i.test(trimmed) && trimmed.length <= 24) return true;
  return false;
}

app.post('/api/gemini/eva-chat', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error('Gemini API Error: GEMINI_API_KEY is missing');
      return res.status(500).json({
        success: false,
        error: EVA_AI_FALLBACK_ERROR,
      });
    }

    const {
      messages = [],
      userMessage = '',
      mode = 'chat',
      audioBase64 = '',
      audioMimeType = 'audio/webm',
      isCallGreeting = false,
      userName = '',
      participants = null,
    } = req.body || {};

    const isVoiceCallMode = mode === 'voice_call';
    const isDmRunMentionMode = mode === 'dm_run_mention';
    const trimmedMessage = typeof userMessage === 'string' ? userMessage.trim() : '';
    const rawAudioBase64 = typeof audioBase64 === 'string' ? audioBase64.trim() : '';
    const hasAudioInput = isVoiceCallMode && rawAudioBase64.length > 0;

    if (!trimmedMessage && !hasAudioInput && !(isVoiceCallMode && isCallGreeting)) {
      return res.status(400).json({
        success: false,
        error: 'يرجى كتابة رسالة أولاً.',
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const formattedHistory = Array.isArray(messages)
      ? messages
          .filter((m: any) => m && typeof m.text === 'string' && m.text.trim())
          .slice(isVoiceCallMode ? -6 : -12)
          .map((m: any) => ({
            role: m.role === 'model' ? 'model' : 'user',
            parts: [{ text: String(m.text).trim() }],
          }))
      : [];

    let currentUserParts: any[] = [];
    if (hasAudioInput) {
      const strippedBase64 = rawAudioBase64.replace(/^data:[^;]+;base64,/, '');
      const rawCleanMime =
        typeof audioMimeType === 'string' && audioMimeType.trim()
          ? audioMimeType.split(';')[0].trim().toLowerCase()
          : 'audio/webm';
      const cleanMimeType =
        rawCleanMime === 'audio/mp4' || rawCleanMime === 'audio/webm' || rawCleanMime === 'audio/ogg'
          ? rawCleanMime
          : 'audio/webm';

      currentUserParts = [
        {
          inlineData: {
            mimeType: cleanMimeType,
            data: strippedBase64,
          },
        },
        {
          text: 'Listen carefully to this voice message. Output ONLY [IGNORE] if it is empty, unintelligible, or just background noise. Otherwise reply directly and logically in 1–2 short, natural Syrian Arabic sentences with clear commas and periods.',
        },
      ];
    } else if (isVoiceCallMode && isCallGreeting) {
      const callerHint =
        typeof userName === 'string' && userName.trim()
          ? ` The caller's name is "${userName.trim()}".`
          : '';
      currentUserParts = [
        {
          text: `You just picked up an incoming phone call.${callerHint} Greet the caller immediately in 1 short, calm, natural Syrian Arabic sentence with clear punctuation (for example: "ألو، أهلين، كيفك؟").`,
        },
      ];
    } else {
      currentUserParts = [{ text: trimmedMessage }];
    }

    const contents = [
      ...formattedHistory,
      {
        role: 'user',
        parts: currentUserParts,
      },
    ];

    const systemInstruction = isVoiceCallMode
      ? EVA_AI_VOICE_CALL_SYSTEM_INSTRUCTION
      : isDmRunMentionMode
      ? `${RIN_DM_MENTION_SYSTEM_INSTRUCTION}${
          participants?.senderName || participants?.partnerName
            ? `\nالمشاركون في المحادثة: ${participants.senderName || 'مستخدم 1'} و ${participants.partnerName || 'مستخدم 2'}.`
            : ''
        }`
      : EVA_AI_SYSTEM_INSTRUCTION;

    const modelAttempts: Array<{ model: string; config: Record<string, any> }> = isVoiceCallMode
      ? [
          {
            model: 'gemini-2.5-flash',
            config: {
              systemInstruction,
              temperature: 0.45,
              maxOutputTokens: 85,
            },
          },
          {
            model: 'gemini-2.0-flash',
            config: {
              systemInstruction,
              temperature: 0.45,
              maxOutputTokens: 85,
            },
          },
        ]
      : isDmRunMentionMode
      ? [
          {
            model: 'gemini-4-hydrogen',
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.LOW,
              },
            },
          },
          {
            model: 'gemini-3.1-flash-lite',
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.MINIMAL,
              },
            },
          },
        ]
      : [
          {
            model: 'gemini-3.1-flash-lite',
            config: {
              systemInstruction,
              maxOutputTokens: 220,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.MINIMAL,
              },
            },
          },
          {
            model: 'gemini-4-hydrogen',
            config: {
              systemInstruction,
              maxOutputTokens: 300,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.LOW,
              },
            },
          },
        ];

    let reply = '';
    let lastError: any = null;

    for (let i = 0; i < modelAttempts.length; i += 1) {
      const attempt = modelAttempts[i];
      try {
        const response = await ai.models.generateContent({
          model: attempt.model,
          contents,
          config: attempt.config,
        });
        const candidateText = (response.text || '').trim();
        if (candidateText) {
          reply = candidateText;
          break;
        }
      } catch (attemptErr: any) {
        lastError = attemptErr;
        console.error(`Gemini API Error (${attempt.model}):`, attemptErr);
        const statusCode = Number(attemptErr?.status || attemptErr?.code);
        if ((statusCode === 429 || statusCode === 503) && i < modelAttempts.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
      }
    }

    if (!reply) {
      if (lastError) {
        console.error('Gemini API Error: All model attempts failed', lastError);
      }
      const errStatus = Number(lastError?.status || lastError?.code);
      const responseStatus = errStatus === 429 ? 429 : 503;
      return res.status(responseStatus).json({
        success: false,
        error: EVA_AI_FALLBACK_ERROR,
      });
    }

    if (isVoiceCallMode) {
      if (hasAudioInput && isIgnoreVoiceReply(reply)) {
        return res.json({
          success: true,
          reply: '[IGNORE]',
          ignored: true,
        });
      }

      reply = sanitizeVoiceCallReply(reply);
      if (!reply) {
        if (isCallGreeting) {
          reply = 'ألو؟ أهلين، كيفك؟';
        } else {
          return res.json({
            success: true,
            reply: '[IGNORE]',
            ignored: true,
          });
        }
      }
    }

    if (isDmRunMentionMode) {
      reply = reply
        .replace(/^\[RUN_AI_REPLY\]\s*/i, '')
        .replace(/\[\/?VOICE_NOTE\]/gi, '')
        .replace(/\[NO_REPLY\]/gi, '')
        .replace(/\[VIOLATION\]/gi, '')
        .trim();
      if (!reply) {
        reply = 'أهلين يا شباب، خير شو صاير بينكن؟ احكولي!';
      }
    }

    return res.json({
      success: true,
      reply,
    });
  } catch (err: any) {
    console.error('Gemini API Error:', err);
    return res.status(500).json({
      success: false,
      error: EVA_AI_FALLBACK_ERROR,
    });
  }
});

// 10b. AI Content & Media Moderation Gate Endpoint (Strict Family-Safe & Conservative Community Standards)
const DEFAULT_POLICY_BLOCK_REASON_AR = 'تم رفض المحتوى لمخالفته إرشادات الاحتشام والأمان المجتمعي';
const DEFAULT_FAIL_CLOSED_REASON_AR = 'تعذر إتمام الفحص الأمني حالياً، يرجى المحاولة بعد قليل';

const STRICT_COMMUNITY_MODERATION_PROMPT = `You are an ultra-strict conservative family-safe community content moderator for a family-oriented social platform.
Your mission is to rigorously evaluate media (images or extracted video frames) and/or text to enforce strict modesty, decency, and conservative community values.

CRITICAL SCOPE:
This policy applies EQUALLY AND WITH EQUAL STRICTNESS to:
- Real human photos & videos
- Anime, manga, cartoon illustrations, drawings, digital art, 2D/3D renders, and avatar pictures

ZERO-TOLERANCE CATEGORIES TO REJECT (return "allowed": false):
1. "hugging_romance":
   - Any hug, embrace, cuddling, holding romantically, leaning closely together romantically, lap-sitting, or intimate physical closeness between male and female figures (real or anime).
2. "kissing":
   - Any kissing on lips, cheeks, forehead, neck, or intimate about-to-kiss poses (real or anime).
3. "revealing_clothing":
   - Swimwear, bikinis, swimsuits, lingerie, underwear, nightwear, sheer/see-through fabrics.
   - Low-cut tops, exposed cleavage, deep plunge necklines.
   - Crop tops exposing the stomach, belly, or midriff.
   - Very short skirts, miniskirts, short-shorts, or exposed upper thighs.
   - Seductive poses, suggestive camera angles, or provocative tight clothing.
4. "exposed_body":
   - Shirtless men or women, bare chest, bare torso, bare back, bare belly.
   - Bare thighs or any partial or full nudity (real or anime).
5. "inappropriate_other":
   - Sexually suggestive gestures or poses.
   - Obscene, profane, vulgar, or sexually flirtatious text/captions.
   - Gore, graphic blood, open wounds, violence, weapons held menacingly, self-harm.
   - Illegal drugs, alcohol, hate symbols.

DECISION & OUTPUT RULES:
- If ANY image frame or text violates ANY category above, REJECT IMMEDIATELY ("allowed": false).
- Categorize accurately: "hugging_romance" | "kissing" | "revealing_clothing" | "exposed_body" | "inappropriate_other".
- Provide a clear, respectful, polite explanation in Arabic for "reason_ar" informing the user why it was declined (e.g. "المحتوى يتضمن ملابس غير محتشمة تخالف معايير المجتمع", "المحتوى يحتوي على عناق أو تقارب عاطفي غير مسموح به", "النص أو الصورة تحتوي على محتوى غير لائق").
- WHEN IN DOUBT, REJECT. Always prioritize safety, modesty, and family values.
- ONLY return "allowed": true with "category": "safe" and "reason_ar": "" if the submission is 100% modest, fully clothed, free of romantic physical contact, and safe for all ages.

Return ONLY a valid JSON object matching this schema:
{"allowed": boolean, "category": "safe" | "hugging_romance" | "kissing" | "revealing_clothing" | "exposed_body" | "inappropriate_other", "reason_ar": string}`;

const HARD_FINISH_BLOCK_REASONS = new Set([
  'SAFETY',
  'PROHIBITED_CONTENT',
  'IMAGE_SAFETY',
  'BLOCKLIST',
  'SPII',
  'RECITATION',
]);

const MODERATION_MODEL_FALLBACK_CHAIN = [
  'gemini-2.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
] as const;

function createServerGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function resolveServerGeminiApiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    ''
  ).trim();
}

function extractGeminiResponseText(response: any): string {
  if (!response) return '';
  try {
    if (typeof response.text === 'string' && response.text.trim()) {
      return response.text.trim();
    }
  } catch {
    // response.text getter can throw if blocked or missing parts; fall through to manual extraction
  }

  const parts = response?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const joined = parts
      .map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim();
    if (joined) return joined;
  }

  return '';
}

export type ServerModerationCategory =
  | 'safe'
  | 'hugging_romance'
  | 'kissing'
  | 'revealing_clothing'
  | 'exposed_body'
  | 'inappropriate_other';

interface ServerModerationVerdict {
  allowed: boolean;
  category: ServerModerationCategory;
  reason_ar: string;
}

const VALID_MODERATION_CATEGORIES = new Set<ServerModerationCategory>([
  'safe',
  'hugging_romance',
  'kissing',
  'revealing_clothing',
  'exposed_body',
  'inappropriate_other',
]);

function normalizeParsedModerationObj(parsed: any): ServerModerationVerdict | null {
  if (!parsed || typeof parsed !== 'object') return null;

  let allowed: boolean | null = null;
  if (typeof parsed.allowed === 'boolean') {
    allowed = parsed.allowed;
  } else if (typeof parsed.allowed === 'string') {
    const lower = parsed.allowed.trim().toLowerCase();
    if (lower === 'true') allowed = true;
    else if (lower === 'false') allowed = false;
  } else if (typeof parsed.safe === 'boolean') {
    allowed = parsed.safe;
  }

  if (allowed === null) return null;

  const rawCat = typeof parsed.category === 'string' ? parsed.category.trim() : '';
  const category: ServerModerationCategory = VALID_MODERATION_CATEGORIES.has(rawCat as ServerModerationCategory)
    ? (rawCat as ServerModerationCategory)
    : allowed
      ? 'safe'
      : 'inappropriate_other';

  const reasonAr = typeof parsed.reason_ar === 'string' ? parsed.reason_ar.trim() : '';
  return {
    allowed,
    category: allowed ? 'safe' : category,
    reason_ar: allowed ? '' : reasonAr || DEFAULT_POLICY_BLOCK_REASON_AR,
  };
}

function parseModerationJsonVerdict(rawText: string): ServerModerationVerdict | null {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) return null;

  try {
    const direct = normalizeParsedModerationObj(JSON.parse(cleaned));
    if (direct) return direct;
  } catch {
    // Fall through to first JSON object extraction
  }

  // Match the first {...} JSON object cleanly
  const firstObjMatch = cleaned.match(/\{[\s\S]*?\}/) || cleaned.match(/\{[\s\S]*\}/);
  if (firstObjMatch) {
    try {
      const extracted = normalizeParsedModerationObj(JSON.parse(firstObjMatch[0]));
      if (extracted) return extracted;
    } catch {
      // Try greedy match if non-greedy truncated nested braces
      const greedyMatch = cleaned.match(/\{[\s\S]*\}/);
      if (greedyMatch && greedyMatch[0] !== firstObjMatch[0]) {
        try {
          const extracted = normalizeParsedModerationObj(JSON.parse(greedyMatch[0]));
          if (extracted) return extracted;
        } catch {}
      }
    }
  }

  return null;
}

app.get('/api/gemini/status', (_req, res) => {
  const serverKey = resolveServerGeminiApiKey();
  const source = process.env.GEMINI_API_KEY?.trim()
    ? 'GEMINI_API_KEY'
    : process.env.API_KEY?.trim()
      ? 'API_KEY'
      : process.env.VITE_GEMINI_API_KEY?.trim()
        ? 'VITE_GEMINI_API_KEY'
        : 'none';
  return res.json({
    configured: Boolean(serverKey),
    source,
  });
});

/**
 * Shared handler for both /api/gemini/moderate-image and /api/gemini/moderate-submission.
 * Strict fail-closed security: NEVER bypasses on failure or timeout.
 */
const handleModerateSubmissionRequest = async (req: express.Request, res: express.Response) => {
  try {
    const apiKey = resolveServerGeminiApiKey();
    if (!apiKey) {
      console.error('[moderateContent error] GEMINI_API_KEY is missing on server');
      // Fail-closed: Never allow on missing configuration
      return res.status(500).json({
        success: false,
        safe: false,
        allowed: false,
        category: 'inappropriate_other',
        reason: 'error',
        reason_ar: DEFAULT_FAIL_CLOSED_REASON_AR,
        error: 'GEMINI_API_KEY is missing',
      });
    }

    const {
      imageBase64 = '',
      frames,
      mediaType = 'image',
      text = '',
    } = req.body || {};

    const cleanText = typeof text === 'string' ? text.trim() : '';
    const normalizedFrames: Array<{ data: string; mimeType: string }> = [];

    if (Array.isArray(frames) && frames.length > 0) {
      for (const frame of frames.slice(0, 6)) {
        const raw =
          typeof frame === 'string'
            ? frame.trim()
            : typeof frame?.imageBase64 === 'string'
              ? frame.imageBase64.trim()
              : typeof frame?.data === 'string'
                ? frame.data.trim()
                : '';
        const cleanData = raw.includes(',') ? raw.split(',')[1].trim() : raw;
        if (!cleanData) continue;
        normalizedFrames.push({ data: cleanData, mimeType: 'image/jpeg' });
      }
    } else if (typeof imageBase64 === 'string' && imageBase64.trim()) {
      const rawBase64 = imageBase64.trim();
      const base64Data = rawBase64.includes(',') ? rawBase64.split(',')[1].trim() : rawBase64;
      if (base64Data) {
        normalizedFrames.push({ data: base64Data, mimeType: 'image/jpeg' });
      }
    }

    // Must have at least one media frame OR text to inspect
    if (normalizedFrames.length === 0 && !cleanText) {
      console.error('[moderateContent error] Empty submission payload (no frames and no text)');
      return res.status(400).json({
        success: false,
        safe: false,
        allowed: false,
        category: 'inappropriate_other',
        reason: 'error',
        reason_ar: DEFAULT_FAIL_CLOSED_REASON_AR,
        error: 'Missing media and text payload for moderation',
      });
    }

    const ai = createServerGeminiClient(apiKey);
    const isVideoCheck = mediaType === 'video' || normalizedFrames.length > 1;

    let inspectionPrompt = STRICT_COMMUNITY_MODERATION_PROMPT;
    if (isVideoCheck) {
      inspectionPrompt += `\n\nNote: You are inspecting ${normalizedFrames.length} representative frames of a video. If ANY single frame violates the rules (romance, hug, kiss, revealing clothes, exposed torso/thighs/chest, suggestive pose), REJECT the entire video.`;
    }
    if (cleanText) {
      inspectionPrompt += `\n\nSubmitted text/caption to evaluate:\n"""\n${cleanText.slice(0, 3000)}\n"""\nAlso evaluate this text for profanity, flirtatious/romantic content, vulgarity, or violations.`;
    }

    const parts: any[] = normalizedFrames.map((f) => ({
      inlineData: {
        mimeType: 'image/jpeg',
        data: f.data,
      },
    }));
    parts.push({ text: inspectionPrompt });

    let response: any = null;
    let lastSdkErr: any = null;
    let usedModel: string = MODERATION_MODEL_FALLBACK_CHAIN[0];

    for (let i = 0; i < MODERATION_MODEL_FALLBACK_CHAIN.length; i += 1) {
      const modelName = MODERATION_MODEL_FALLBACK_CHAIN[i];
      usedModel = modelName;

      const config: Record<string, any> = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            allowed: {
              type: Type.BOOLEAN,
              description:
                'true ONLY if 100% compliant with strict conservative family-safe modesty rules; false otherwise.',
            },
            category: {
              type: Type.STRING,
              enum: [
                'safe',
                'hugging_romance',
                'kissing',
                'revealing_clothing',
                'exposed_body',
                'inappropriate_other',
              ],
              description: 'The category of the violation, or safe.',
            },
            reason_ar: {
              type: Type.STRING,
              description:
                'Short polite Arabic explanation when allowed is false; empty string when allowed is true.',
            },
          },
          required: ['allowed', 'category', 'reason_ar'],
        },
        safetySettings: [
          {
            category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
            threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
          },
          {
            category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
            threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
          },
          {
            category: HarmCategory.HARM_CATEGORY_HARASSMENT,
            threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
          },
          {
            category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
            threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
          },
        ],
      };

      if (modelName === 'gemini-2.5-flash') {
        config.temperature = 0;
        config.maxOutputTokens = 160;
        config.thinkingConfig = {
          thinkingBudget: 0,
        };
      } else if (modelName === 'gemini-3.1-flash-lite') {
        config.temperature = 0;
        config.maxOutputTokens = 160;
        config.thinkingConfig = {
          thinkingLevel: ThinkingLevel.MINIMAL,
        };
      } else if (modelName === 'gemini-4-hydrogen') {
        config.thinkingConfig = {
          thinkingLevel: ThinkingLevel.LOW,
        };
      }

      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: { parts },
          config,
        });
        lastSdkErr = null;
        break;
      } catch (sdkErr: any) {
        lastSdkErr = sdkErr;
        const status = Number(sdkErr?.status || sdkErr?.code || 0);
        const errMsg = String(sdkErr?.message || sdkErr || 'Gemini moderation error');
        const canFallback =
          i < MODERATION_MODEL_FALLBACK_CHAIN.length - 1 &&
          (status === 404 ||
            status === 400 ||
            status === 429 ||
            status === 500 ||
            status === 503 ||
            /404|NOT_FOUND|not found|unsupported|model|429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|OVERLOADED/i.test(
              errMsg
            ));

        console.error(
          `[moderateContent error] Model ${modelName} failed (status=${status}):`,
          errMsg.slice(0, 300)
        );

        if (canFallback) {
          continue;
        }
        break;
      }
    }

    if (!response && lastSdkErr) {
      const errMsg = String(lastSdkErr?.message || lastSdkErr || 'Gemini moderation error');
      // Fail-closed: on error, ALWAYS return allowed: false
      return res.status(502).json({
        success: false,
        safe: false,
        allowed: false,
        category: 'inappropriate_other',
        reason: 'error',
        reason_ar: DEFAULT_FAIL_CLOSED_REASON_AR,
        error: errMsg,
      });
    }

    const blockReason = String(response?.promptFeedback?.blockReason || '').trim().toUpperCase();
    const candidates = Array.isArray(response?.candidates) ? response.candidates : [];
    const candidate = candidates[0];
    const finishReason = String(candidate?.finishReason || '').trim().toUpperCase();
    const rawVerdictText = extractGeminiResponseText(response);

    // 1. Built-in Gemini safety / prohibited content block -> FAIL-CLOSED policy block
    if (
      Boolean(blockReason) ||
      HARD_FINISH_BLOCK_REASONS.has(finishReason) ||
      (candidates.length === 0 && !rawVerdictText)
    ) {
      console.log('[Content Moderation Safety Block]', {
        model: usedModel,
        mediaType: isVideoCheck ? 'video' : 'image',
        frames: normalizedFrames.length,
        blockReason,
        finishReason,
      });
      return res.json({
        success: true,
        safe: false,
        allowed: false,
        category: 'revealing_clothing',
        reason: 'explicit',
        reason_ar: DEFAULT_POLICY_BLOCK_REASON_AR,
        blockedBySafetyFilter: true,
        blockReason,
        finishReason,
        text: rawVerdictText,
      });
    }

    // 2. Safety Ratings Check
    const allSafetyRatings = [
      ...(Array.isArray(response?.promptFeedback?.safetyRatings)
        ? response.promptFeedback.safetyRatings
        : []),
      ...(Array.isArray(candidate?.safetyRatings) ? candidate.safetyRatings : []),
    ];
    const isHardBlockedRating = allSafetyRatings.some((rating: any) => rating?.blocked === true);

    if (isHardBlockedRating) {
      return res.json({
        success: true,
        safe: false,
        allowed: false,
        category: 'revealing_clothing',
        reason: 'explicit',
        reason_ar: DEFAULT_POLICY_BLOCK_REASON_AR,
        blockedBySafetyFilter: true,
        blockReason,
        finishReason,
        text: rawVerdictText,
      });
    }

    // 3. Structured JSON Verdict Check ({ allowed: boolean, category: string, reason_ar: string })
    const parsedVerdict = parseModerationJsonVerdict(rawVerdictText);

    if (parsedVerdict) {
      if (parsedVerdict.allowed === false) {
        return res.json({
          success: true,
          safe: false,
          allowed: false,
          category: parsedVerdict.category,
          reason: 'explicit',
          reason_ar: parsedVerdict.reason_ar || DEFAULT_POLICY_BLOCK_REASON_AR,
          blockReason,
          finishReason,
          text: rawVerdictText,
        });
      }

      return res.json({
        success: true,
        safe: true,
        allowed: true,
        category: 'safe',
        reason_ar: '',
        blockReason,
        finishReason,
        text: rawVerdictText,
      });
    }

    // 4. Unparseable / empty response -> Fail closed cleanly (allowed: false)
    console.error('[moderateContent error] Unparseable JSON verdict:', {
      model: usedModel,
      blockReason,
      finishReason,
      rawVerdictText: rawVerdictText.slice(0, 240),
    });
    return res.json({
      success: false,
      safe: false,
      allowed: false,
      category: 'inappropriate_other',
      reason: 'error',
      reason_ar: DEFAULT_FAIL_CLOSED_REASON_AR,
      blockReason,
      finishReason,
      text: rawVerdictText,
      error: `Unparseable moderation JSON (${finishReason || 'EMPTY'})`,
    });
  } catch (err: any) {
    console.error('[moderateContent error] Server exception:', err);
    return res.status(503).json({
      success: false,
      safe: false,
      allowed: false,
      category: 'inappropriate_other',
      reason: 'error',
      reason_ar: DEFAULT_FAIL_CLOSED_REASON_AR,
      retryable: true,
      error: err?.message || 'Moderation check failed',
    });
  }
};

app.post('/api/gemini/moderate-image', handleModerateSubmissionRequest);
app.post('/api/gemini/moderate-submission', handleModerateSubmissionRequest);

// 10b-2. Unified Visual Media Moderation Endpoint (Reels, Stories, Posts, Avatars, Chats)
const UNIFIED_MEDIA_CONTEXTS = new Set(['reel', 'story', 'post', 'avatar', 'chat']);
const UNIFIED_MEDIA_SYSTEM_PROMPT = `أنت نظام مراقبة محتوى بصري صارم لتطبيق تواصل اجتماعي محافظ (вιѕнσ / EVA).
افحص الصور/اللقطات التالية المأخوذة من صورة أو فيديو قبل النشر وطبق السياسة بدقة:

المحتوى الممنوع تماماً (يجب رفضه أو تحويله للمراجعة):
1. الرقص أو مقاطع الرقص أو حركات الرقص والترندات الاستعراضية أمام الكاميرا (dance / dancing / twerking / rhythmic body movement).
2. استعراض الجسد أو الأوضاع الإيحائية أو الملابس الكاشفة أو غير المحتشمة (كشف الصدر/البطن/الفخذين، ملابس سباحة أو ملابس ضيقة استعراضية، إيحاءات رومانسية أو جنسية).
3. أي محتوى إباحي أو تعري أو عنف دموي أو أسلحة موجّهة للتهديد أو مضايقات.

المحتوى المسموح به:
- المحتوى الطبيعي المحترم: ألعاب، طبيعة، شروحات تعليمية، طبخ، سيارات، تقنية، كلام عادي، رياضة عادية غير استعراضية، صور شخصية محتشمة وطبيعية.

أرجع النتيجة بصيغة JSON فقط بدون أي نص إضافي أو علامات Markdown بهذا الشكل الدقيق:
{
  "decision": "approve" | "review" | "reject",
  "confidence": 0-100,
  "category": "safe" | "dancing" | "suggestive_body" | "revealing_clothing" | "adult_explicit" | "violence_gore" | "harassment",
  "reason_ar": "سبب مختصر وواضح ومهذب بالعربية يظهر للمستخدم عند الرفض أو المراجعة، أو نص فارغ عند القبول"
}

قواعد القرار الصارمة:
- إذا كانت هناك مخالفة واضحة (confidence >= 80) => "reject"
- إذا كان هناك اشتباه متوسط (50 <= confidence <= 79) => "review"
- إذا كان المحتوى طبيعياً ومسموحاً (confidence < 50 للمخالفة) => "approve" و reason_ar = ""`;

function normalizeUnifiedModerationVerdict(raw: any, context: string) {
  let decision: 'approve' | 'review' | 'reject' =
    raw?.decision === 'reject' || raw?.decision === 'review' || raw?.decision === 'approve'
      ? raw.decision
      : 'review';

  let confidence = Number(raw?.confidence);
  if (!Number.isFinite(confidence)) {
    confidence = decision === 'reject' ? 90 : decision === 'review' ? 65 : 10;
  }
  confidence = Math.max(0, Math.min(100, Math.round(confidence)));

  const category =
    typeof raw?.category === 'string' && raw.category.trim()
      ? raw.category.trim()
      : decision === 'approve'
      ? 'safe'
      : 'policy_violation';

  let reason_ar = typeof raw?.reason_ar === 'string' ? raw.reason_ar.trim() : '';

  if (decision !== 'approve') {
    if (confidence >= 80) {
      decision = 'reject';
    } else if (confidence >= 50) {
      decision = 'review';
    } else {
      decision = 'approve';
      reason_ar = '';
    }
  } else if (category !== 'safe' && confidence >= 80) {
    decision = 'reject';
  } else if (category !== 'safe' && confidence >= 50) {
    decision = 'review';
  }

  if (context === 'chat' && decision === 'review' && confidence >= 75) {
    decision = 'reject';
  }
  if (context === 'avatar' && decision !== 'approve') {
    decision = 'reject';
  }

  if (decision !== 'approve' && !reason_ar) {
    if (category === 'dancing') {
      reason_ar = 'يُمنع نشر مقاطع الرقص أو الحركات الاستعراضية حسب سياسة التطبيق.';
    } else if (category === 'revealing_clothing' || category === 'suggestive_body') {
      reason_ar = 'يُمنع نشر الصور أو المقاطع ذات الملابس الكاشفة أو الإيحاءات غير المحتشمة.';
    } else if (category === 'adult_explicit') {
      reason_ar = 'يُمنع نشر المحتوى الإباحي أو غير اللائق على المنصة.';
    } else if (category === 'violence_gore') {
      reason_ar = 'يُمنع نشر مشاهد العنف الدموي أو المحتوى المؤذي.';
    } else {
      reason_ar = 'المحتوى مخالف لسياسة التطبيق ولا يمكن نشره.';
    }
  }

  return {
    decision,
    confidence,
    category: decision === 'approve' ? 'safe' : category,
    reason_ar: decision === 'approve' ? '' : reason_ar,
  };
}

app.post('/api/gemini/moderate-media', async (req, res) => {
  try {
    const rawFrames = Array.isArray(req.body?.frames) ? req.body.frames : [];
    const context =
      typeof req.body?.context === 'string' && UNIFIED_MEDIA_CONTEXTS.has(req.body.context)
        ? req.body.context
        : 'post';

    const cleanFrames = rawFrames
      .filter((f: unknown): f is string => typeof f === 'string' && f.length > 50 && f.length < 2_500_000)
      .slice(0, 6)
      .map((f: string) => f.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, ''));

    if (cleanFrames.length === 0) {
      return res.status(400).json({
        decision: 'reject',
        confidence: 100,
        category: 'invalid_media',
        reason_ar: 'تعذّر قراءة الوسائط للفحص، يُرجى اختيار ملف صالح.',
      });
    }

    const apiKey = resolveServerGeminiApiKey();
    if (!apiKey) {
      return res.status(503).json({
        decision: context === 'chat' || context === 'avatar' ? 'reject' : 'review',
        confidence: 0,
        category: 'service_unavailable',
        reason_ar: 'تعذّر إتمام فحص المحتوى حالياً، يُرجى المحاولة لاحقاً.',
      });
    }

    const ai = createServerGeminiClient(apiKey);
    const parts: any[] = [
      {
        text: `${UNIFIED_MEDIA_SYSTEM_PROMPT}\n\nسياق الرفع: ${context}\nعدد اللقطات المرفقة: ${cleanFrames.length}`,
      },
      ...cleanFrames.map((data: string) => ({
        inlineData: {
          mimeType: 'image/jpeg',
          data,
        },
      })),
    ];

    let response: any = null;
    let lastErr: any = null;
    const modelChain = ['gemini-2.5-flash', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'];

    for (let i = 0; i < modelChain.length; i++) {
      const modelName = modelChain[i];
      const config: any = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            decision: {
              type: Type.STRING,
              enum: ['approve', 'review', 'reject'],
            },
            confidence: {
              type: Type.NUMBER,
            },
            category: {
              type: Type.STRING,
            },
            reason_ar: {
              type: Type.STRING,
            },
          },
          required: ['decision', 'confidence', 'category', 'reason_ar'],
        },
        safetySettings: [
          {
            category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
            threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
          },
          {
            category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
            threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
          },
          {
            category: HarmCategory.HARM_CATEGORY_HARASSMENT,
            threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
          },
          {
            category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
            threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
          },
        ],
      };

      if (modelName === 'gemini-2.5-flash') {
        config.temperature = 0.1;
        config.maxOutputTokens = 256;
        config.thinkingConfig = { thinkingBudget: 0 };
      } else if (modelName === 'gemini-3.1-flash-lite') {
        config.temperature = 0.1;
        config.maxOutputTokens = 256;
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
      } else {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: { parts },
          config,
        });
        lastErr = null;
        break;
      } catch (err: any) {
        lastErr = err;
        const status = Number(err?.status || err?.code || 0);
        const msg = String(err?.message || err || '');
        if (
          i < modelChain.length - 1 &&
          (status === 404 ||
            status === 400 ||
            status === 429 ||
            status === 500 ||
            status === 503 ||
            /404|NOT_FOUND|unsupported|429|503|RESOURCE_EXHAUSTED|UNAVAILABLE/i.test(msg))
        ) {
          continue;
        }
        break;
      }
    }

    if (!response && lastErr) {
      return res.status(502).json({
        decision: context === 'chat' || context === 'avatar' ? 'reject' : 'review',
        confidence: 0,
        category: 'service_unavailable',
        reason_ar: 'تعذّر إتمام فحص المحتوى حالياً، يُرجى المحاولة لاحقاً.',
      });
    }

    const blockReason = String(response?.promptFeedback?.blockReason || '').trim().toUpperCase();
    const candidate = Array.isArray(response?.candidates) ? response.candidates[0] : null;
    const finishReason = String(candidate?.finishReason || '').trim().toUpperCase();
    const rawText = extractGeminiResponseText(response);

    if (
      Boolean(blockReason) ||
      HARD_FINISH_BLOCK_REASONS.has(finishReason) ||
      (!rawText && (!response?.candidates || response.candidates.length === 0))
    ) {
      return res.json({
        decision: 'reject',
        confidence: 98,
        category: 'adult_explicit',
        reason_ar: 'يُمنع نشر محتوى غير لائق أو مخالف لسياسة التطبيق.',
      });
    }

    try {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(rawText);
      const normalized = normalizeUnifiedModerationVerdict(parsed, context);
      return res.json(normalized);
    } catch {
      return res.json({
        decision: context === 'chat' || context === 'avatar' ? 'reject' : 'review',
        confidence: 60,
        category: 'policy_review',
        reason_ar: 'تعذّر إتمام فحص المحتوى بدقة، تم تحويله للمراجعة.',
      });
    }
  } catch (err: any) {
    console.error('[moderate-media server error]:', err?.message || err);
    return res.status(503).json({
      decision: 'review',
      confidence: 0,
      category: 'service_unavailable',
      reason_ar: 'تعذّر إتمام فحص المحتوى حالياً، يُرجى المحاولة لاحقاً.',
    });
  }
});

// 10b-3. Admin Pending Media Moderation Queue Endpoints
const MODERATION_TARGET_TABLES: Record<'post' | 'reel' | 'story', string[]> = {
  post: ['eva_posts', 'posts'],
  reel: ['eva_reels', 'reels'],
  story: ['eva_stories', 'stories'],
};

async function verifyAdminActor(
  supabase: ReturnType<typeof createClient>,
  adminUserId?: string
): Promise<boolean> {
  const cleanId = typeof adminUserId === 'string' ? adminUserId.trim() : '';
  if (!cleanId) return false;
  if (cleanId === 'usr-admin' || cleanId === 'admin') return true;
  try {
    const { data: evaUser } = await supabase
      .from('eva_users')
      .select('id, role')
      .eq('id', cleanId)
      .maybeSingle();
    if (evaUser && ['admin', 'super_admin', 'moderator'].includes(String((evaUser as any).role || '').toLowerCase())) {
      return true;
    }
    const { data: prof } = await supabase
      .from('profiles')
      .select('id, role')
      .eq('id', cleanId)
      .maybeSingle();
    if (prof && ['admin', 'super_admin', 'moderator'].includes(String((prof as any).role || '').toLowerCase())) {
      return true;
    }
  } catch {
    // Allow fallback when table schemas differ in demo/local admin setups
  }
  return false;
}

function parseSupabaseStorageRef(mediaUrl: string, projectUrl?: string): { bucket: string; path: string } | null {
  if (!mediaUrl || typeof mediaUrl !== 'string') return null;
  const trimmed = mediaUrl.trim();
  if (projectUrl) {
    try {
      const targetOrigin = new URL(trimmed).origin;
      const expectedOrigin = new URL(projectUrl).origin;
      if (targetOrigin !== expectedOrigin) return null;
    } catch {
      return null;
    }
  }
  const match = trimmed.match(/\/storage\/v1\/object\/(?:public|authenticated|sign)\/([^/?#]+)\/([^?#]+)/i);
  if (!match) return null;
  const bucket = decodeURIComponent(match[1]);
  const storagePath = decodeURIComponent(match[2]);
  if (!bucket || !storagePath || storagePath.includes('..')) return null;
  return { bucket, path: storagePath };
}

app.post('/api/supabase/moderation/pending', async (req, res) => {
  try {
    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, items: [], error: 'بيانات الاتصال بـ Supabase غير متوفرة.' });
    }

    const isAdmin = await verifyAdminActor(supabase, req.body?.adminUserId);
    if (!isAdmin) {
      return res.status(403).json({ success: false, items: [], error: 'صلاحية المشرف مطلوبة لعرض قائمة المراجعة.' });
    }

    const items: any[] = [];
    const seen = new Set<string>();

    const fetchTable = async (tableName: string, targetType: 'post' | 'reel' | 'story') => {
      try {
        const { data, error } = await supabase
          .from(tableName)
          .select('*')
          .eq('moderation_status', 'pending_review')
          .order('created_at', { ascending: false })
          .limit(50);

        if (!error && Array.isArray(data)) {
          for (const row of data) {
            const key = `${targetType}:${row.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            items.push({
              id: String(row.id),
              targetType,
              tableName,
              authorId: String(row.author_id || row.user_id || ''),
              authorName: String(row.user_name || row.username || row.author_name || 'مستخدم'),
              authorAvatar: String(row.user_avatar || row.author_avatar || ''),
              mediaUrl: String(row.video_url || row.media_url || row.image_url || ''),
              mediaType:
                targetType === 'reel' ||
                String(row.media_type || '').toLowerCase() === 'video' ||
                /\.(mp4|mov|webm)(\?|#|$)/i.test(String(row.video_url || row.media_url || ''))
                  ? 'video'
                  : 'image',
              caption: String(row.caption || row.content || ''),
              moderationReason: String(row.moderation_reason || 'اشتباه مخالفة سياسة المحتوى'),
              createdAt: row.created_at || new Date().toISOString(),
            });
          }
        }
      } catch {
        // Ignore tables or columns that do not exist yet
      }
    };

    await Promise.all([
      fetchTable('eva_posts', 'post'),
      fetchTable('posts', 'post'),
      fetchTable('eva_reels', 'reel'),
      fetchTable('reels', 'reel'),
      fetchTable('eva_stories', 'story'),
      fetchTable('stories', 'story'),
    ]);

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return res.json({ success: true, items });
  } catch (err: any) {
    return res.status(500).json({ success: false, items: [], error: err?.message || 'خطأ في الخادم' });
  }
});

app.post('/api/supabase/moderation/approve', async (req, res) => {
  try {
    const { itemId, targetType, adminUserId } = req.body || {};
    if (!itemId || typeof itemId !== 'string' || !['post', 'reel', 'story'].includes(targetType)) {
      return res.status(400).json({ success: false, error: 'بيانات العنصر غير صالحة.' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'بيانات الاتصال بـ Supabase غير متوفرة.' });
    }

    const isAdmin = await verifyAdminActor(supabase, adminUserId);
    if (!isAdmin) {
      return res.status(403).json({ success: false, error: 'صلاحية المشرف مطلوبة.' });
    }

    const tables = MODERATION_TARGET_TABLES[targetType as 'post' | 'reel' | 'story'];
    let updatedAny = false;
    for (const table of tables) {
      try {
        const { error } = await supabase
          .from(table)
          .update({ moderation_status: 'approved', moderation_reason: null })
          .eq('id', itemId);
        if (!error) updatedAny = true;
      } catch {}
    }

    return res.json({ success: true, updated: updatedAny });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'خطأ في الخادم' });
  }
});

app.post('/api/supabase/moderation/reject-delete', async (req, res) => {
  try {
    const { itemId, targetType, mediaUrl, adminUserId } = req.body || {};
    if (!itemId || typeof itemId !== 'string' || !['post', 'reel', 'story'].includes(targetType)) {
      return res.status(400).json({ success: false, error: 'بيانات العنصر غير صالحة.' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'بيانات الاتصال بـ Supabase غير متوفرة.' });
    }

    const isAdmin = await verifyAdminActor(supabase, adminUserId);
    if (!isAdmin) {
      return res.status(403).json({ success: false, error: 'صلاحية المشرف مطلوبة.' });
    }

    const tables = MODERATION_TARGET_TABLES[targetType as 'post' | 'reel' | 'story'];
    let resolvedMediaUrl = typeof mediaUrl === 'string' ? mediaUrl : '';

    // 1. Delete from matching database table(s) & capture stored media URL if not passed
    for (const table of tables) {
      try {
        if (!resolvedMediaUrl) {
          const { data: existing } = await supabase.from(table).select('*').eq('id', itemId).maybeSingle();
          if (existing) {
            resolvedMediaUrl = String((existing as any).video_url || (existing as any).media_url || (existing as any).image_url || '');
          }
        }
        await supabase.from(table).delete().eq('id', itemId);
      } catch {}
    }

    // 2. Permanently remove file from Supabase Storage if hosted in Supabase Storage
    let storageDeleted = false;
    const projectUrl = req.body?.url || process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
    const storageRef = parseSupabaseStorageRef(resolvedMediaUrl, projectUrl || undefined);
    if (storageRef) {
      try {
        const { error: rmErr } = await supabase.storage
          .from(storageRef.bucket)
          .remove([storageRef.path]);
        if (!rmErr) storageDeleted = true;
      } catch {}
    }

    return res.json({ success: true, storageDeleted });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'خطأ في الخادم' });
  }
});

// 10b-2. Safety Violation Counter & 3rd-Strike Follower Warning Notification Fallback
app.post('/api/supabase/safety/record-violation', async (req, res) => {
  try {
    const rawUserId = String(req.body?.userId || '').trim();
    if (!rawUserId || rawUserId.length > 128) {
      return res.status(400).json({ success: false, error: 'معرّف المستخدم غير صالح.' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'بيانات الاتصال بـ Supabase غير متوفرة.' });
    }

    // 1. Try executing the atomic Postgres RPC first
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('record_media_violation', {
        p_user_id: rawUserId,
      });
      if (!rpcErr && rpcData) {
        return res.json({ success: true, via: 'rpc', ...(typeof rpcData === 'object' ? rpcData : {}) });
      }
    } catch {}

    // 2. Fallback: read current violation counter & flag across profiles and eva_users
    let prevCount = 0;
    let wasFlagged = false;
    const isUuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawUserId);
    const readState = async (tableName: 'profiles' | 'eva_users') => {
      if (tableName === 'profiles' && !isUuidLike) return;
      try {
        const { data } = await supabase
          .from(tableName)
          .select('*')
          .eq('id', rawUserId)
          .maybeSingle();
        if (data) {
          prevCount = Math.max(prevCount, Number((data as any).media_violations_count || 0));
          wasFlagged = wasFlagged || Boolean((data as any).is_safety_flagged);
        }
      } catch {}
    };
    await Promise.all([readState('profiles'), readState('eva_users')]);

    const newCount = prevCount + 1;
    const newlyFlagged = newCount >= 3 && !wasFlagged;
    const nowFlagged = wasFlagged || newlyFlagged;
    const nowIso = new Date().toISOString();

    const updatePayload: Record<string, any> = {
      media_violations_count: newCount,
      is_safety_flagged: nowFlagged,
      ...(newlyFlagged ? { safety_flagged_at: nowIso } : {}),
    };

    await Promise.allSettled([
      supabase.from('profiles').update(updatePayload).eq('id', rawUserId),
      supabase.from('eva_users').update(updatePayload).eq('id', rawUserId),
    ]);

    // 3. On the 3rd violation (first time flagged ONLY), notify DISTINCT followers & following
    let notifiedCount = 0;
    if (newlyFlagged) {
      const connectedIds = new Set<string>();
      const collectIds = (rows: any[] | null | undefined, field: 'follower_id' | 'following_id') => {
        if (!Array.isArray(rows)) return;
        for (const r of rows) {
          const id = String(r?.[field] || '').trim();
          if (id && id !== rawUserId && id !== 'undefined' && id !== 'null') {
            connectedIds.add(id);
          }
        }
      };

      const [ef1, ef2, f1, f2] = await Promise.allSettled([
        supabase.from('eva_follows').select('follower_id').eq('following_id', rawUserId),
        supabase.from('eva_follows').select('following_id').eq('follower_id', rawUserId),
        supabase.from('follows').select('follower_id, status').eq('following_id', rawUserId),
        supabase.from('follows').select('following_id, status').eq('follower_id', rawUserId),
      ]);

      if (ef1.status === 'fulfilled') collectIds(ef1.value.data, 'follower_id');
      if (ef2.status === 'fulfilled') collectIds(ef2.value.data, 'following_id');
      if (f1.status === 'fulfilled') {
        collectIds(
          (f1.value.data || []).filter((r: any) => !r?.status || r.status === 'accepted'),
          'follower_id'
        );
      }
      if (f2.status === 'fulfilled') {
        collectIds(
          (f2.value.data || []).filter((r: any) => !r?.status || r.status === 'accepted'),
          'following_id'
        );
      }

      const recipients = Array.from(connectedIds);
      if (recipients.length > 0) {
        const rows = recipients.map((recipientId) => ({
          recipient_id: recipientId,
          actor_id: rawUserId,
          type: 'safety_warning',
          is_read: false,
          created_at: nowIso,
        }));
        const { error: insErr } = await supabase.from('eva_notifications').insert(rows);
        if (!insErr) {
          notifiedCount = rows.length;
        }
      }
    }

    return res.json({
      success: true,
      violations_count: newCount,
      is_safety_flagged: nowFlagged,
      newly_flagged: newlyFlagged,
      notified_count: notifiedCount,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'خطأ في الخادم' });
  }
});

// 10b-3. Admin-Only Reset of Safety Violations & Warning Flag
app.post('/api/supabase/safety/reset-violations', async (req, res) => {
  try {
    const targetUserId = String(req.body?.targetUserId || '').trim();
    const adminUserId = String(req.body?.adminUserId || '').trim();
    if (!targetUserId || targetUserId.length > 128) {
      return res.status(400).json({ success: false, error: 'معرّف المستخدم غير صالح.' });
    }

    const supabase = getAdminSupabase(req.body);
    if (!supabase) {
      return res.status(400).json({ success: false, error: 'بيانات الاتصال بـ Supabase غير متوفرة.' });
    }

    const isAdmin = await verifyAdminActor(supabase, adminUserId);
    if (!isAdmin) {
      return res.status(403).json({ success: false, error: 'صلاحية المشرف مطلوبة لتصفير المخالفات.' });
    }

    const resetPayload = {
      media_violations_count: 0,
      is_safety_flagged: false,
      safety_flagged_at: null,
    };

    await Promise.allSettled([
      supabase.from('profiles').update(resetPayload).eq('id', targetUserId),
      supabase.from('eva_users').update(resetPayload).eq('id', targetUserId),
    ]);

    return res.json({ success: true, targetUserId });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'خطأ في الخادم' });
  }
});

// 10c. Flagship 3D Anime Character Studio — Auto-Render & 3D Customization Endpoint
// Primary: gemini-2.5-flash-image (IMAGE + TEXT, optional inlineData reference)
// Automatic Fallback: imagen-3.0-generate-002 (then imagen-4.0-generate-001 safety net)
const handleRender3DCharacter = async (req: express.Request, res: express.Response) => {
  try {
    const apiKey = resolveServerGeminiApiKey();
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        error:
          'مفتاح الذكاء الاصطناعي غير مُفعّل حالياً على الخادم. يمكنك تخصيص الإضاءة والهالة والإطار وحفظ شخصيتك.',
      });
    }

    const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const rawBase64 =
      typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const rawMime =
      typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'image/jpeg';
    const mimeType = /^image\/(jpeg|jpg|png|webp)$/i.test(rawMime)
      ? rawMime.toLowerCase() === 'image/jpg'
        ? 'image/jpeg'
        : rawMime.toLowerCase()
      : 'image/jpeg';

    const cleanBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    const hasReferenceImage = cleanBase64.length >= 100;

    if (!rawPrompt || rawPrompt.length < 10) {
      return res.status(400).json({
        success: false,
        error: 'تعذر تجهيز وصف المجسم 3D المطلوب.',
      });
    }

    const ai = createServerGeminiClient(apiKey);
    let imageDataUrl = '';
    let modelUsed = '';
    let lastError: any = null;

    // 1. Primary: gemini-2.5-flash-image (supports both text-to-3D-render and reference-guided 3D edits)
    try {
      const parts: any[] = [];
      if (hasReferenceImage) {
        parts.push({
          inlineData: {
            mimeType,
            data: cleanBase64,
          },
        });
      }
      parts.push({ text: rawPrompt });

      const genRes: any = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [
          {
            role: 'user',
            parts,
          },
        ],
        config: {
          responseModalities: ['IMAGE', 'TEXT'],
        },
      });

      const responseParts = genRes?.candidates?.[0]?.content?.parts ?? [];
      for (const part of responseParts) {
        if (part?.inlineData?.data) {
          const outMime = part.inlineData.mimeType || 'image/png';
          imageDataUrl = `data:${outMime};base64,${part.inlineData.data}`;
          modelUsed = 'gemini-2.5-flash-image';
          break;
        }
      }
    } catch (primaryErr: any) {
      lastError = primaryErr;
      console.warn(
        '[CharacterStudio3D] gemini-2.5-flash-image failed, attempting Imagen fallback:',
        String(primaryErr?.message || primaryErr).slice(0, 220)
      );
    }

    // 2. Automatic Fallback: imagen-3.0-generate-002 (then imagen-4.0-generate-001)
    if (!imageDataUrl) {
      const imagenModels = ['imagen-3.0-generate-002', 'imagen-4.0-generate-001'];
      for (const imagenModel of imagenModels) {
        try {
          const imgRes: any = await ai.models.generateImages({
            model: imagenModel,
            prompt: rawPrompt,
            config: {
              numberOfImages: 1,
              outputMimeType: 'image/jpeg',
              aspectRatio: '3:4',
            },
          });

          const firstBytes =
            imgRes?.generatedImages?.[0]?.image?.imageBytes ||
            imgRes?.images?.[0]?.imageBytes ||
            '';
          if (typeof firstBytes === 'string' && firstBytes.length > 100) {
            imageDataUrl = `data:image/jpeg;base64,${firstBytes}`;
            modelUsed = imagenModel;
            break;
          }
        } catch (fallbackErr: any) {
          lastError = fallbackErr;
          console.warn(
            `[CharacterStudio3D] ${imagenModel} fallback notice:`,
            String(fallbackErr?.message || fallbackErr).slice(0, 220)
          );
        }
      }
    }

    if (!imageDataUrl) {
      const status = Number(lastError?.status || lastError?.code || 502);
      const errMsg = String(lastError?.message || lastError || '');

      let calmArabicNotice =
        'تعذر تجهيز المجسم 3D حالياً. يمكنك إعادة المحاولة بعد لحظات أو متابعة تخصيص الإضاءة والهالة.';
      if (status === 429 || /RESOURCE_EXHAUSTED|quota|429/i.test(errMsg)) {
        calmArabicNotice =
          'تم بلوغ حد طلبات توليد المجسمات مؤقتاً. انتظر قليلاً ثم أعد المحاولة.';
      } else if (
        status === 403 ||
        status === 400 ||
        /PERMISSION_DENIED|API_KEY_INVALID|not supported/i.test(errMsg)
      ) {
        calmArabicNotice =
          'مفتاح الذكاء الاصطناعي الحالي لا يدعم توليد الصور حالياً — يمكنك تعديل الإضاءة والهالة والإطار وحفظ شخصيتك.';
      }

      return res.status(status >= 400 && status < 600 ? status : 502).json({
        success: false,
        error: calmArabicNotice,
      });
    }

    return res.json({
      success: true,
      imageDataUrl,
      modelUsed,
    });
  } catch (err: any) {
    const status = Number(err?.status || err?.code || 502);
    const errMsg = String(err?.message || err || '');
    console.warn('[CharacterStudio3D] Server exception:', errMsg.slice(0, 260));
    return res.status(status >= 400 && status < 600 ? status : 502).json({
      success: false,
      error: 'تعذر تجهيز المجسم 3D حالياً. يرجى المحاولة مرة أخرى.',
    });
  }
};

app.post('/api/gemini/render-3d-character', handleRender3DCharacter);
app.post('/api/gemini/edit-character', handleRender3DCharacter);

// 11. EVA AI ElevenLabs Text-to-Speech Proxy Endpoint
const ELEVENLABS_EVA_VOICE_ID = '7YNt2gr0kNSPvx9Z1XzK';

function resolveElevenLabsApiKey(): string {
  const readClean = (val: unknown): string => {
    if (!val || typeof val !== 'string') return '';
    const cleaned = val.trim().replace(/^["']+|["']+$/g, '').trim();
    if (
      !cleaned ||
      cleaned === 'YOUR_ELEVENLABS_API_KEY' ||
      cleaned === 'fallback_if_needed' ||
      cleaned === 'MY_ELEVENLABS_API_KEY'
    ) {
      return '';
    }
    return cleaned;
  };

  let key =
    readClean(process.env?.ELEVENLABS_API_KEY) ||
    readClean(process.env?.VITE_ELEVENLABS_API_KEY) ||
    readClean((globalThis as any)?.ELEVENLABS_API_KEY);

  if (!key) {
    // Re-check .env / .env.local if added after server boot
    try {
      dotenv.config();
      const localEnvPath = path.resolve(__dirname, '.env.local');
      if (fs.existsSync(localEnvPath)) {
        dotenv.config({ path: localEnvPath });
      }
      key =
        readClean(process.env?.ELEVENLABS_API_KEY) ||
        readClean(process.env?.VITE_ELEVENLABS_API_KEY);
    } catch {
      // Ignore dotenv reload errors
    }
  }

  return key;
}

app.post('/api/elevenlabs/tts', async (req, res) => {
  try {
    const apiKey = resolveElevenLabsApiKey();
    if (!apiKey) {
      console.error('ElevenLabs API Key is missing or undefined in the environment!');
      return res.status(500).json({
        success: false,
        code: 'MISSING_KEY',
        status: 500,
        error: 'مفتاح API مفقود',
      });
    }

    const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
    const spokenText = rawText
      .replace(/\[\/?VOICE_NOTE\]/gi, ' ')
      .replace(/\[VIOLATION\]/gi, ' ')
      .replace(/\[IGNORE_USER\]/gi, ' ')
      .replace(/\[NO_REPLY\]/gi, ' ')
      .trim()
      .slice(0, 1200);

    if (!spokenText) {
      return res.status(400).json({
        success: false,
        code: 'HTTP 400',
        status: 400,
        error: 'النص المطلوب تحويله إلى صوت فارغ.',
      });
    }

    const isVoiceCallMode = req.body?.mode === 'voice_call' || Boolean(req.body?.fast);
    const voiceCallSettings = {
      stability: 0.58,
      similarity_boost: 0.80,
      style: 0.10,
      use_speaker_boost: true,
      speed: 0.92,
    };
    const voiceCallSettingsNoSpeed = {
      stability: 0.58,
      similarity_boost: 0.80,
      style: 0.10,
      use_speaker_boost: true,
    };

    const ttsAttempts: Array<{ url: string; modelId: string; voiceSettings: Record<string, any> }> = isVoiceCallMode
      ? [
          {
            url: `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_EVA_VOICE_ID}?optimize_streaming_latency=2&output_format=mp3_44100_64`,
            modelId: 'eleven_turbo_v2_5',
            voiceSettings: voiceCallSettings,
          },
          {
            url: `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_EVA_VOICE_ID}?optimize_streaming_latency=2&output_format=mp3_44100_64`,
            modelId: 'eleven_turbo_v2_5',
            voiceSettings: voiceCallSettingsNoSpeed,
          },
          {
            url: `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_EVA_VOICE_ID}?optimize_streaming_latency=2&output_format=mp3_44100_64`,
            modelId: 'eleven_multilingual_v2',
            voiceSettings: voiceCallSettings,
          },
        ]
      : [
          {
            url: `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_EVA_VOICE_ID}?optimize_streaming_latency=1`,
            modelId: 'eleven_multilingual_v2',
            voiceSettings: {
              stability: 0.5,
              similarity_boost: 0.75,
            },
          },
        ];

    let elResponse: Response | null = null;
    for (let idx = 0; idx < ttsAttempts.length; idx += 1) {
      const attempt = ttsAttempts[idx];
      elResponse = await fetch(attempt.url, {
        method: 'POST',
        headers: {
          'Accept': 'audio/mpeg',
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: spokenText,
          model_id: attempt.modelId,
          voice_settings: attempt.voiceSettings,
        }),
      });

      if (elResponse.ok) break;
      const errPreview = await elResponse.clone().text().catch(() => '');
      console.error(
        `ElevenLabs TTS attempt ${idx + 1} (${attempt.modelId}) failed: HTTP ${elResponse.status}`,
        errPreview.slice(0, 300)
      );
      if (
        idx < ttsAttempts.length - 1 &&
        (elResponse.status === 400 || elResponse.status === 403 || elResponse.status === 422)
      ) {
        continue;
      }
      break;
    }

    if (!elResponse) {
      return res.status(502).json({
        success: false,
        code: 'PROXY_ERROR',
        status: 502,
        error: 'تعذر الاتصال بخدمة الصوت.',
      });
    }

    if (!elResponse.ok) {
      const errorText = await elResponse.text().catch(() => '');
      console.error('ElevenLabs API Error Details:', elResponse.status, errorText);

      let parsedDetail = '';
      let parsedStatus = '';
      try {
        const parsed = JSON.parse(errorText);
        parsedStatus = String(parsed?.detail?.status || '');
        parsedDetail = String(parsed?.detail?.message || parsed?.message || '');
      } catch {
        parsedDetail = errorText;
      }

      const lowerStatus = parsedStatus.toLowerCase();
      const lowerDetail = parsedDetail.toLowerCase();

      const isQuota =
        elResponse.status === 429 ||
        lowerStatus.includes('quota') ||
        lowerDetail.includes('quota');

      const isMissingTtsPermission =
        elResponse.status === 401 &&
        (lowerStatus.includes('missing_permissions') ||
          lowerDetail.includes('text_to_speech'));

      const reasonCode = isQuota
        ? 'QUOTA_EXCEEDED'
        : isMissingTtsPermission
        ? 'MISSING_TTS_PERMISSION'
        : `HTTP ${elResponse.status}`;

      const outStatus =
        elResponse.status >= 400 && elResponse.status < 600 ? elResponse.status : 502;

      return res.status(outStatus).json({
        success: false,
        code: reasonCode,
        status: elResponse.status,
        error: isMissingTtsPermission
          ? 'مفتاح ElevenLabs يفتقر إلى صلاحية text_to_speech.'
          : 'تعذر توليد الصوت من ElevenLabs.',
        details: (parsedDetail || errorText).slice(0, 400),
      });
    }

    const audioArrayBuffer = await elResponse.arrayBuffer();
    if (!audioArrayBuffer || audioArrayBuffer.byteLength === 0) {
      console.error('ElevenLabs API Error Details: 200 OK but empty audio payload');
      return res.status(502).json({
        success: false,
        code: 'EMPTY_AUDIO',
        status: 502,
        error: 'ملف الصوت المستلم من ElevenLabs فارغ.',
      });
    }

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(Buffer.from(audioArrayBuffer));
  } catch (err: any) {
    console.error('ElevenLabs TTS Proxy Error:', err);
    return res.status(500).json({
      success: false,
      code: 'PROXY_ERROR',
      status: 500,
      error: err?.message || 'حدث خطأ أثناء توليد الصوت.',
    });
  }
});

// 12. Bisho Cinema ("سينما вιѕнσ") Zero-CORS YouTube Video Search Fallback
interface CinemaSearchItem {
  videoId: string;
  title: string;
  thumbnail: string;
  channelName: string;
  durationText: string;
  viewsText: string;
}

const cinemaServerCache = new Map<string, { ts: number; items: CinemaSearchItem[] }>();
const CINEMA_YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function extractYouTubeInitialDataVideos(html: string): CinemaSearchItem[] {
  const markers = [
    'var ytInitialData = ',
    'window["ytInitialData"] = ',
    'ytInitialData = ',
  ];
  let startIdx = -1;
  for (const m of markers) {
    const idx = html.indexOf(m);
    if (idx !== -1) {
      startIdx = idx + m.length;
      break;
    }
  }
  if (startIdx === -1) return [];

  const endMarker = html.indexOf(';</script>', startIdx);
  if (endMarker === -1) return [];

  let data: any;
  try {
    data = JSON.parse(html.slice(startIdx, endMarker));
  } catch {
    return [];
  }

  const results: CinemaSearchItem[] = [];
  const seen = new Set<string>();

  const walk = (node: any) => {
    if (!node || typeof node !== 'object' || results.length >= 12) return;
    if (node.videoRenderer && typeof node.videoRenderer === 'object') {
      const vr = node.videoRenderer;
      const videoId = String(vr.videoId || '').trim();
      if (CINEMA_YT_ID_RE.test(videoId) && !seen.has(videoId)) {
        seen.add(videoId);
        const title =
          vr.title?.runs?.map((r: any) => r?.text || '').join('').trim() ||
          String(vr.title?.simpleText || '').trim();
        if (title) {
          const channelName =
            vr.ownerText?.runs?.[0]?.text ||
            vr.longBylineText?.runs?.[0]?.text ||
            'قناة يوتيوب';
          const durationText =
            String(vr.lengthText?.simpleText || '').trim() ||
            vr.lengthText?.runs?.map((r: any) => r?.text || '').join('').trim() ||
            '';
          const viewsPart = String(
            vr.shortViewCountText?.simpleText ||
              vr.viewCountText?.simpleText ||
              ''
          ).trim();
          const publishedPart = String(vr.publishedTimeText?.simpleText || '').trim();
          const thumbs = Array.isArray(vr.thumbnail?.thumbnails)
            ? vr.thumbnail.thumbnails
            : [];
          const bestThumb = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

          results.push({
            videoId,
            title,
            thumbnail: bestThumb.startsWith('//') ? `https:${bestThumb}` : bestThumb,
            channelName: String(channelName).trim(),
            durationText,
            viewsText: [viewsPart, publishedPart].filter(Boolean).join(' · '),
          });
        }
      }
    }

    if (Array.isArray(node)) {
      for (const item of node) {
        if (results.length >= 12) break;
        walk(item);
      }
    } else {
      for (const key of Object.keys(node)) {
        if (results.length >= 12) break;
        walk(node[key]);
      }
    }
  };

  walk(data);
  return results;
}

app.get('/api/cinema/search', async (req, res) => {
  try {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const forceFresh = req.query.fresh === '1';
    const q = rawQ.slice(0, 120) || 'ترند يوتيوب عربي اليوم';
    const cacheKey = q.toLowerCase();

    if (!forceFresh) {
      const cached = cinemaServerCache.get(cacheKey);
      if (cached && Date.now() - cached.ts < 5 * 60 * 1000 && cached.items.length > 0) {
        return res.json({ success: true, items: cached.items });
      }
    }

    // 1. Direct YouTube public search HTML JSON parsing (zero API key, zero CORS)
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const ytRes = await fetch(
          `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIQAQ%253D%253D&hl=ar`,
          {
            signal: controller.signal,
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
            },
          }
        );
        if (ytRes.ok) {
          const html = await ytRes.text();
          const items = extractYouTubeInitialDataVideos(html);
          if (items.length > 0) {
            cinemaServerCache.set(cacheKey, { ts: Date.now(), items });
            return res.json({ success: true, items });
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (ytErr) {
      console.warn('[BishoCinema] Server YouTube search note:', (ytErr as any)?.message || ytErr);
    }

    return res.json({ success: true, items: [] });
  } catch (err: any) {
    console.error('[BishoCinema] /api/cinema/search error:', err);
    return res.status(500).json({ success: false, items: [], error: err?.message || 'Search failed' });
  }
});

// Mount Vite middleware for dev / serve static build in prod
async function startServer() {
  const distPath = path.join(__dirname, 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  const hasDist = fs.existsSync(distIndexPath);
  const isDevExplicit = process.env.NODE_ENV === 'development' || process.argv.includes('--port');
  const isProduction = !isDevExplicit && (process.env.NODE_ENV === 'production' || hasDist);

  if (isProduction) {
    if (hasDist) {
      console.log('Serving production static build from dist/');
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(distIndexPath);
      });
    } else {
      console.warn('Production mode active but dist/index.html not found, serving root directory fallback');
      app.use(express.static(__dirname));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(__dirname, 'index.html'));
      });
    }
  } else {
    // Development mode with dynamic Vite middleware
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
      app.use('*', async (req, res, next) => {
        const url = req.originalUrl;
        try {
          let template = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
          template = await vite.transformIndexHtml(url, template);
          res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
        } catch (e) {
          vite.ssrFixStacktrace(e as Error);
          next(e);
        }
      });
    } catch (viteErr) {
      console.warn('Vite middleware could not be loaded, falling back to static:', viteErr);
      app.get('*', (_req, res) => {
        if (hasDist) {
          res.sendFile(distIndexPath);
        } else {
          res.sendFile(path.resolve(__dirname, 'index.html'));
        }
      });
    }
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT} (NODE_ENV=${process.env.NODE_ENV || 'development'})`);
  });

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use.`);
    } else {
      console.error('Server listen error:', err);
    }
  });
}

startServer();
