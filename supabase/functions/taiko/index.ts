// /taiko backend: reads a Taiko no Tatsujin result screen with Claude.
//
// POST { action: "read", image }   signed in as the owner; image = base64 JPEG → { result, usage }
//
// Secrets: ANTHROPIC_API_KEY.
// Deploy with --no-verify-jwt: this function checks the caller itself.
import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk@1.25.0/helpers/zod";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@4";

const OWNER = "7daad197-1051-471b-86fd-d9087c6eb385";
const MODEL = "claude-opus-5-6";
/** The page sends a few hundred KB; anything far above that is a mistake. */
const MAX_BASE64_LENGTH = 4_000_000;

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Keep in step with TaikoResult in src/app/taiko/read-result.ts.
const Result = z.object({
  isResult: z.boolean().describe("太鼓の達人のリザルト画面かどうか"),
  title: z.string().nullable().describe("曲名（画面の表記のまま）"),
  difficulty: z.enum(["かんたん", "ふつう", "むずかしい", "おに", "おに（裏）"]).nullable(),
  score: z.number().int().nullable().describe("今回のスコア"),
  ka: z.number().int().nullable().describe("「可」の数"),
  fuka: z.number().int().nullable().describe("「不可」の数"),
  shinuchi: z.boolean().nullable().describe("真打かどうか。画面から判断できなければ null"),
});

const PROMPT = `太鼓の達人（アーケードまたは家庭用）のリザルト画面の画像です。画面をスマホで撮った写真のこともあります。内容を読み取ってください。

- 数字は一桁ずつ確認する。読めない項目や写っていない項目は、推測せず null にする。
- score は今回のスコア。自己ベスト、ハイスコアとの差、他のプレイヤーのスコアと取り違えない。
- 2人プレイの場合は、1P（左側または上側）の結果を読む。
- 「良」「可」「不可」「連打数」「最大コンボ数」が並んでいるので、行を取り違えない。
- shinuchi は「真打」の表示やアイコンがあれば true、通常の配点だと画面からわかれば false、どちらとも言えなければ null。
- リザルト画面でなければ isResult を false にし、他はすべて null にする。`;

async function read(image: string) {
  if (!env("ANTHROPIC_API_KEY")) throw new Error("ANTHROPIC_API_KEY が設定されていません");
  const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY"), timeout: 60_000, maxRetries: 1 });
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: "low", format: zodOutputFormat(Result) },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
          { type: "text", text: PROMPT },
        ],
      },
    ],
  });
  if (res.stop_reason !== "end_turn" || !res.parsed_output) {
    throw new Error(`読み取れませんでした（${res.stop_reason}）`);
  }
  return {
    result: res.parsed_output,
    usage: { input: res.usage.input_tokens, output: res.usage.output_tokens },
  };
}

/** Whether the caller is the signed-in owner. */
async function isOwner(req: Request): Promise<boolean> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data } = await db.auth.getUser(token);
  return data.user?.id === OWNER;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    if (!(await isOwner(req))) return json({ error: "ログインしていません" }, 401);
    const body = await req.json().catch(() => ({}));
    if (body.action !== "read") return json({ error: "unknown action" }, 400);
    if (typeof body.image !== "string" || !body.image) return json({ error: "画像がありません" }, 400);
    if (body.image.length > MAX_BASE64_LENGTH) return json({ error: "画像が大きすぎます" }, 413);
    return json(await read(body.image));
  } catch (e) {
    console.error(e);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: "ANTHROPIC_API_KEY が無効です" }, 500);
    if (e instanceof Anthropic.RateLimitError) return json({ error: "混み合っています。少し待ってから試してください" }, 429);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
