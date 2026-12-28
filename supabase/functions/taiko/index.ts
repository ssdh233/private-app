// /taiko backend: keeps the screenshots in Google Drive and the results in taiko_records.
//
// All signed in as the owner:
// POST { action: "status" }                  → { connected }
// POST { action: "connect", refreshToken }   Google refresh token with the drive.file scope
// POST { action: "save", record, readTitle, image }
//                                            readTitle = as the OCR read it, image = base64 JPEG → { id }
// POST { action: "update", id, record }      → { id }
// POST { action: "delete", id }              the picture goes to the trash → { id }
// POST { action: "image", id }               id of the record → the JPEG
//
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (the OAuth client of the Supabase Google login).
// Deploy with --no-verify-jwt: this function checks the caller itself.
import { createClient } from "npm:@supabase/supabase-js@2";

const OWNER = "7daad197-1051-471b-86fd-d9087c6eb385";
/** Only files made by this app are visible with it. */
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const FOLDER_NAME = "太鼓の達人";
const FOLDER_TYPE = "application/vnd.google-apps.folder";
/** The page sends a few hundred KB; anything far above that is a mistake. */
const MAX_BASE64_LENGTH = 4_000_000;
// Keep in step with src/app/taiko/genres.ts.
const GENRES = [
  "ポップス",
  "キッズ",
  "アニメ",
  "ボーカロイド™曲",
  "ゲームミュージック",
  "バラエティ",
  "クラシック",
  "ナムコオリジナル",
];
const DIFFICULTIES = ["かんたん", "ふつう", "むずかしい", "おに", "おに（裏）"];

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

/** An error whose message is meant for the page. */
class UserError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

// ---- Google ----

/** null = Google no longer accepts the refresh token. */
async function accessToken(refreshToken: string): Promise<{ token: string; scope: string } | null> {
  if (!env("GOOGLE_CLIENT_ID") || !env("GOOGLE_CLIENT_SECRET")) {
    throw new UserError("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET が設定されていません", 500);
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const body = await res.json();
  if (body.error === "invalid_grant") return null;
  if (!res.ok) throw new Error(`Google: ${body.error_description ?? body.error ?? res.status}`);
  return { token: body.access_token, scope: body.scope ?? "" };
}

async function drive(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(`https://www.googleapis.com/${url}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  });
  if (res.ok || res.status === 404) return res;
  const body = await res.json().catch(() => null);
  throw new Error(`Google Drive: ${body?.error?.message ?? res.status}`);
}

type Connection = { token: string; folderId: string | null };

async function connection(): Promise<Connection> {
  const { data, error } = await db.from("taiko_drive").select("refresh_token, folder_id").eq("user_id", OWNER).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.refresh_token) throw new UserError("Google Drive と連携していません", 409);
  const access = await accessToken(data.refresh_token);
  if (!access) {
    await db.from("taiko_drive").update({ refresh_token: null }).eq("user_id", OWNER);
    throw new UserError("Google Drive との連携が切れました。もう一度連携してください", 409);
  }
  return { token: access.token, folderId: data.folder_id };
}

/** The app's folder; made again when it was deleted. */
async function folder({ token, folderId }: Connection): Promise<string> {
  if (folderId) {
    const res = await drive(token, `drive/v3/files/${folderId}?fields=trashed`);
    if (res.ok && !(await res.json()).trashed) return folderId;
  }
  const res = await drive(token, "drive/v3/files?fields=id", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_TYPE }),
  });
  const { id } = await res.json();
  const { error } = await db.from("taiko_drive").update({ folder_id: id }).eq("user_id", OWNER);
  if (error) throw new Error(error.message);
  return id;
}

async function upload(token: string, folderId: string, name: string, image: Uint8Array<ArrayBuffer>): Promise<string> {
  const boundary = crypto.randomUUID();
  const metadata = JSON.stringify({ name, parents: [folderId], mimeType: "image/jpeg" });
  const res = await drive(token, "upload/drive/v3/files?uploadType=multipart&fields=id", {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
      `--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`,
      image,
      `\r\n--${boundary}--`,
    ]),
  });
  if (!res.ok) throw new Error(`Google Drive: ${res.status}`);
  return (await res.json()).id;
}

// ---- handlers ----

async function status() {
  const { data, error } = await db.from("taiko_drive").select("refresh_token").eq("user_id", OWNER).maybeSingle();
  if (error) throw new Error(error.message);
  return { connected: !!data?.refresh_token };
}

async function connect(refreshToken: unknown) {
  if (typeof refreshToken !== "string" || !refreshToken) throw new UserError("トークンがありません");
  const access = await accessToken(refreshToken);
  if (!access) throw new UserError("Google に接続できませんでした。もう一度連携してください");
  if (!access.scope.split(" ").includes(SCOPE)) {
    throw new UserError("Google Drive の権限が許可されていません。連携の画面でチェックを入れてください");
  }
  const { error } = await db
    .from("taiko_drive")
    .upsert({ user_id: OWNER, refresh_token: refreshToken, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  return { connected: true };
}

/** Checks what the page sent. */
function parseRecord(r: Record<string, unknown>) {
  const count = (key: string, required = false) => {
    const v = r[key];
    if (v === null && !required) return null;
    if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 99_999_999) throw new UserError(`${key} が正しくありません`);
    return v as number;
  };
  const title = typeof r.title === "string" ? r.title.trim().slice(0, 200) : "";
  if (!title) throw new UserError("曲名がありません");
  if (r.difficulty !== null && !DIFFICULTIES.includes(r.difficulty as string)) throw new UserError("難易度が正しくありません");
  // A page still open from before these two existed does not send them.
  const genre = r.genre ?? null;
  if (genre !== null && !GENRES.includes(genre as string)) throw new UserError("ジャンルが正しくありません");
  const level = r.level ?? null;
  if (level !== null && !(Number.isInteger(level) && (level as number) >= 1 && (level as number) <= 10)) {
    throw new UserError("★の数が正しくありません");
  }
  if (typeof r.shinuchi !== "boolean") throw new UserError("真打が正しくありません");
  // A page still open from before this existed does not send it: what is saved then stays.
  const cleared = r.cleared;
  if (cleared !== undefined && cleared !== null && typeof cleared !== "boolean") throw new UserError("クリアが正しくありません");
  const playedAt = new Date(r.played_at as string);
  if (isNaN(playedAt.getTime())) throw new UserError("日時が正しくありません");
  return {
    title,
    genre: genre as string | null,
    difficulty: r.difficulty as string | null,
    level: level as number | null,
    score: count("score", true)!,
    ryou: count("ryou"),
    ka: count("ka"),
    fuka: count("fuka"),
    combo: count("combo"),
    renda: count("renda"),
    shinuchi: r.shinuchi,
    ...(cleared === undefined ? {} : { cleared: cleared as boolean | null }),
    played_at: playedAt.toISOString(),
  };
}

async function save(body: Record<string, unknown>) {
  if (typeof body.image !== "string" || !body.image) throw new UserError("画像がありません");
  if (body.image.length > MAX_BASE64_LENGTH) throw new UserError("画像が大きすぎます", 413);
  const record = parseRecord((body.record ?? {}) as Record<string, unknown>);
  const readTitle = typeof body.readTitle === "string" ? body.readTitle.trim().slice(0, 200) || null : null;
  const image = Uint8Array.from(atob(body.image), (c) => c.charCodeAt(0));

  const c = await connection();
  // "2026-12-25 21:24 曲名.jpg", in Japanese time
  const time = new Date(record.played_at).toLocaleString("sv-SE", { timeZone: "Asia/Tokyo" }).slice(0, 16);
  const fileId = await upload(c.token, await folder(c), `${time} ${record.title}.jpg`, image);
  const { data, error } = await db
    .from("taiko_records")
    .insert({ ...record, read_title: readTitle, user_id: OWNER, drive_file_id: fileId })
    .select("id")
    .single();
  if (error) {
    // Leave no picture behind without its record.
    await drive(c.token, `drive/v3/files/${fileId}`, { method: "DELETE" }).catch(console.error);
    throw new Error(error.message);
  }
  return { id: data.id };
}

async function update(id: unknown, record: unknown) {
  if (typeof id !== "string") throw new UserError("id がありません");
  const { data, error } = await db
    .from("taiko_records")
    .update(parseRecord((record ?? {}) as Record<string, unknown>))
    .eq("id", id)
    .eq("user_id", OWNER)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new UserError("記録が見つかりません", 404);
  return { id };
}

/** The Google Drive file of a record. */
async function fileOf(id: unknown): Promise<string> {
  if (typeof id !== "string") throw new UserError("id がありません");
  const { data, error } = await db.from("taiko_records").select("drive_file_id").eq("id", id).eq("user_id", OWNER).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new UserError("記録が見つかりません", 404);
  return data.drive_file_id;
}

async function remove(id: unknown) {
  const fileId = await fileOf(id);
  const { token } = await connection();
  // Already gone (404) is fine.
  await drive(token, `drive/v3/files/${fileId}?fields=id`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ trashed: true }),
  });
  const { error } = await db.from("taiko_records").delete().eq("id", id as string).eq("user_id", OWNER);
  if (error) throw new Error(error.message);
  return { id };
}

async function image(id: unknown) {
  const fileId = await fileOf(id);
  const { token } = await connection();
  const res = await drive(token, `drive/v3/files/${fileId}?alt=media`);
  if (!res.ok) throw new UserError("Google Drive に画像がありません", 404);
  // supabase-js hands this type over as a Blob.
  return new Response(res.body, { headers: { ...cors, "Content-Type": "application/octet-stream" } });
}

/** Whether the caller is the signed-in owner. */
async function isOwner(req: Request): Promise<boolean> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data } = await db.auth.getUser(token);
  return data.user?.id === OWNER;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    if (!(await isOwner(req))) return json({ error: "ログインしていません" }, 401);
    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case "status":
        return json(await status());
      case "connect":
        return json(await connect(body.refreshToken));
      case "save":
        return json(await save(body));
      case "update":
        return json(await update(body.id, body.record));
      case "delete":
        return json(await remove(body.id));
      case "image":
        return await image(body.id);
      default:
        return json({ error: "unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
