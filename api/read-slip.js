// Vercel Serverless Function: อ่านสลิปด้วย Claude
// คีย์ Anthropic อยู่ที่ฝั่งเซิร์ฟเวอร์เท่านั้น (Environment Variables ของ Vercel)
const CATS = ["อาหาร", "เดินทาง", "ที่พัก/สาธารณูปโภค", "ช้อปปิ้ง", "สุขภาพ", "บันเทิง", "โอนให้ผู้อื่น", "อื่น ๆ"];
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const MEDIA = ["image/jpeg", "image/png", "image/webp", "image/gif"];

const PROMPT_READ =
  "You are reading a Thai bank transfer slip (a mobile-banking screenshot, a PromptPay confirmation, or a photo of a slip). The image is attached.\n" +
  "Copy exactly what is printed. Never guess or complete a digit. If something is blurry, cropped or ambiguous, use null for it and add its field name to \"unclear\".\n" +
  "Reply with ONLY one JSON object with these keys:\n" +
  "{\"is_slip\": true or false,\n" +
  " \"date\": \"YYYY-MM-DD\" in the Gregorian calendar (Thai slips print Buddhist years such as 2569 or 69: subtract 543),\n" +
  " \"time\": \"HH:MM\" or null,\n" +
  " \"amount_text\": \"the transferred amount exactly as printed, e.g. 1,250.00\",\n" +
  " \"fee_text\": \"the fee exactly as printed, or null\",\n" +
  " \"ref\": \"the transaction / reference number exactly as printed, or null\",\n" +
  " \"sender\": \"name or null\", \"receiver\": \"name of the person or shop receiving the money, or null\", \"memo\": \"the note field or null\",\n" +
  " \"category\": one of [" + CATS.map((c) => JSON.stringify(c)).join(", ") + "] or null, the best spending category judged from the receiver and memo,\n" +
  " \"unclear\": a list drawn from [\"date\",\"amount\",\"ref\",\"receiver\"] naming values that were hard to read}";

const PROMPT_CHECK =
  "This is a second, independent check of a Thai bank transfer slip image. Ignore everything except three values. " +
  "Transcribe each digit literally, one by one, and do not correct anything that looks odd.\n" +
  "Reply with ONLY one JSON object: {\"amount_text\": \"the amount exactly as printed\", \"date\": \"YYYY-MM-DD\" in the Gregorian calendar " +
  "(subtract 543 from Buddhist years such as 2569 or 69), \"ref\": \"the transaction / reference number exactly as printed, or null\"}\n" +
  "Use null for any value you cannot read with certainty.";

function parseJson(text) {
  const i = text.indexOf("{");
  const j = text.lastIndexOf("}");
  if (i < 0 || j <= i) throw new Error("no json");
  return JSON.parse(text.slice(i, j + 1));
}

async function getUser(token) {
  const r = await fetch(process.env.SUPABASE_URL + "/auth/v1/user", {
    headers: { Authorization: "Bearer " + token, apikey: process.env.SUPABASE_ANON_KEY },
  });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? u : null;
}

async function askClaude(prompt, b64, mediaType) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 800,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: b64 } },
            { type: "text", text: prompt },
          ],
        },
      ],
    }),
  });
  if (!r.ok) throw new Error("anthropic " + r.status);
  const j = await r.json();
  const text = (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
  return parseJson(text);
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  if (!process.env.ANTHROPIC_API_KEY || !process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
    return res.status(500).json({ error: "server_not_configured" });
  }

  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "unauthorized" });
  let user;
  try { user = await getUser(token); } catch (e) { return res.status(502).json({ error: "auth_unreachable" }); }
  if (!user) return res.status(401).json({ error: "unauthorized" });

  // จำกัดผู้ใช้ที่เรียกได้ (คั่นด้วยจุลภาค) ถ้าไม่ตั้ง = ทุกคนที่ล็อกอินได้
  const allow = (process.env.ALLOWED_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allow.length && !allow.includes(String(user.email || "").toLowerCase())) {
    return res.status(403).json({ error: "forbidden" });
  }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = null; } }
  const image = body && body.image;
  const mediaType = body && body.mediaType;
  if (typeof image !== "string" || !MEDIA.includes(mediaType) || image.length < 100) {
    return res.status(400).json({ error: "bad_request" });
  }
  if (image.length > 3500000) return res.status(413).json({ error: "image_too_large" });

  try {
    const [a, b] = await Promise.all([
      askClaude(PROMPT_READ, image, mediaType),
      askClaude(PROMPT_CHECK, image, mediaType),
    ]);
    return res.status(200).json({ a, b });
  } catch (e) {
    return res.status(502).json({ error: "upstream_error" });
  }
};
