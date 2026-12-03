import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYSTEM_PROMPT = `أنت نظام مراقبة محتوى بصري صارم لتطبيق تواصل اجتماعي محافظ (вιѕнσ / EVA).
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

type MediaContext = "reel" | "story" | "post" | "avatar" | "chat";

const ALLOWED_CONTEXTS = new Set<MediaContext>([
  "reel",
  "story",
  "post",
  "avatar",
  "chat",
]);

function normalizeResult(raw: any, context: MediaContext) {
  let decision: "approve" | "review" | "reject" =
    raw?.decision === "reject" || raw?.decision === "review" || raw?.decision === "approve"
      ? raw.decision
      : "review";

  let confidence = Number(raw?.confidence);
  if (!Number.isFinite(confidence)) {
    confidence = decision === "reject" ? 90 : decision === "review" ? 65 : 10;
  }
  confidence = Math.max(0, Math.min(100, Math.round(confidence)));

  const category =
    typeof raw?.category === "string" && raw.category.trim()
      ? raw.category.trim()
      : decision === "approve"
      ? "safe"
      : "policy_violation";

  let reason_ar =
    typeof raw?.reason_ar === "string" ? raw.reason_ar.trim() : "";

  // Enforce deterministic thresholds
  if (decision !== "approve") {
    if (confidence >= 80) {
      decision = "reject";
    } else if (confidence >= 50) {
      decision = "review";
    } else {
      decision = "approve";
      reason_ar = "";
    }
  } else if (category !== "safe" && confidence >= 80) {
    decision = "reject";
  } else if (category !== "safe" && confidence >= 50) {
    decision = "review";
  }

  // Tighter enforcement for chat media and profile avatars
  if (context === "chat" && decision === "review" && confidence >= 75) {
    decision = "reject";
  }
  if (context === "avatar" && decision === "review" && confidence >= 55) {
    decision = "reject";
  }

  if (decision !== "approve" && !reason_ar) {
    if (category === "dancing") {
      reason_ar = "يُمنع نشر مقاطع الرقص أو الحركات الاستعراضية حسب سياسة التطبيق.";
    } else if (category === "revealing_clothing" || category === "suggestive_body") {
      reason_ar = "يُمنع نشر الصور أو المقاطع ذات الملابس الكاشفة أو الإيحاءات غير المحتشمة.";
    } else if (category === "adult_explicit") {
      reason_ar = "يُمنع نشر المحتوى الإباحي أو غير اللائق على المنصة.";
    } else if (category === "violence_gore") {
      reason_ar = "يُمنع نشر مشاهد العنف الدموي أو المحتوى المؤذي.";
    } else {
      reason_ar = "المحتوى مخالف لسياسة التطبيق ولا يمكن نشره.";
    }
  }

  return {
    decision,
    confidence,
    category: decision === "approve" ? "safe" : category,
    reason_ar: decision === "approve" ? "" : reason_ar,
  };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const rawFrames = Array.isArray(body?.frames) ? body.frames : [];
    const context: MediaContext = ALLOWED_CONTEXTS.has(body?.context)
      ? body.context
      : "post";

    const frames: string[] = rawFrames
      .filter((f: unknown): f is string => typeof f === "string" && f.length > 50)
      .slice(0, 6);

    if (frames.length === 0) {
      return new Response(
        JSON.stringify({
          decision: "reject",
          confidence: 100,
          category: "invalid_media",
          reason_ar: "تعذّر قراءة الوسائط للفحص، يُرجى اختيار ملف صالح.",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          decision: context === "chat" || context === "avatar" ? "reject" : "review",
          confidence: 0,
          category: "service_unavailable",
          reason_ar: "تعذّر إتمام فحص المحتوى حالياً، يُرجى المحاولة لاحقاً.",
        }),
        {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const parts: any[] = [
      {
        text: `${SYSTEM_PROMPT}\n\nسياق الرفع: ${context}\nعدد اللقطات المرفقة: ${frames.length}`,
      },
      ...frames.map((frameData) => {
        const cleanBase64 = frameData.replace(
          /^data:image\/[a-zA-Z0-9.+-]+;base64,/,
          ""
        );
        return {
          inline_data: {
            mime_type: "image/jpeg",
            data: cleanBase64,
          },
        };
      }),
    ];

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            response_mime_type: "application/json",
            temperature: 0.1,
            maxOutputTokens: 256,
          },
        }),
      }
    );

    if (!geminiRes.ok) {
      return new Response(
        JSON.stringify({
          decision: context === "chat" || context === "avatar" ? "reject" : "review",
          confidence: 0,
          category: "service_unavailable",
          reason_ar: "تعذّر إتمام فحص المحتوى حالياً، يُرجى المحاولة لاحقاً.",
        }),
        {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const data = await geminiRes.json();

    // If Gemini safety filters explicitly blocked the prompt/response, treat as high-confidence reject
    const blockReason = data?.promptFeedback?.blockReason;
    const finishReason = data?.candidates?.[0]?.finishReason;
    if (
      blockReason ||
      finishReason === "SAFETY" ||
      finishReason === "PROHIBITED_CONTENT" ||
      finishReason === "IMAGE_SAFETY"
    ) {
      return new Response(
        JSON.stringify({
          decision: "reject",
          confidence: 98,
          category: "adult_explicit",
          reason_ar: "يُمنع نشر محتوى غير لائق أو مخالف لسياسة التطبيق.",
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(text);
    const normalized = normalizeResult(parsed, context);

    return new Response(JSON.stringify(normalized), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("[moderate-media edge error]", err);
    return new Response(
      JSON.stringify({
        decision: "review",
        confidence: 0,
        category: "error",
        reason_ar: "تعذّر إتمام فحص المحتوى حالياً، تم تحويله للمراجعة.",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
