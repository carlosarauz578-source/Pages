// ISLARYX Edge API prototype — NOT DEPLOYED.
// First migration slice: auth/session/profile and /me.
// Remaining clan/evidence/mission/message/ranking routes are intentionally not
// exposed until their atomic PostgreSQL operations and regression tests exist.
//
// Required Edge Function secrets (configure only in Supabase, never GitHub):
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//
// Security note: this prototype preserves scrypt parameters from the Node API.
// Measure CPU usage in Supabase before considering deployment; never weaken the
// password hash to fit a runtime limit.

import { createClient } from "npm:@supabase/supabase-js@2";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!supabaseUrl || !serviceKey) {
  throw new Error("Missing server-side Supabase configuration");
}
const db = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const corsOrigin = Deno.env.get("ORIGIN") ?? "null";
const corsHeaders = {
  "access-control-allow-origin": corsOrigin,
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization,content-type",
  "access-control-max-age": "600",
  "vary": "Origin",
};
const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "content-type": "application/json; charset=utf-8" },
  });

class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const need = (condition: unknown, message: string, status = 400): asserts condition => {
  if (!condition) throw new ApiError(status, message);
};
const text = (value: unknown, max: number, min = 1): string => {
  need(typeof value === "string" && value.trim().length >= min && value.trim().length <= max,
    "Texto no válido");
  return (value as string).trim();
};
const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const hashPassword = (password: string, salt: string) =>
  scryptSync(password, salt, 64).toString("hex");

async function session(userId: number) {
  const token = randomBytes(32).toString("hex");
  const expires = Date.now() + 7 * 864e5;
  const { error } = await db.from("sessions").insert({
    token: hashToken(token), user: userId, expires,
  });
  if (error) throw error;
  return { token };
}

async function authenticatedUser(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  need(token.length > 0, "Inicia sesión", 401);
  const { data: s, error: sessionError } = await db.from("sessions")
    .select("user,expires").eq("token", hashToken(token)).gt("expires", Date.now())
    .maybeSingle();
  if (sessionError) throw sessionError;
  need(s, "Inicia sesión", 401);
  const { data: user, error } = await db.from("users")
    .select("id,name,bio,reviewer").eq("id", s.user).maybeSingle();
  if (error) throw error;
  need(user, "Inicia sesión", 401);
  return { user, tokenHash: hashToken(token) };
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return json(200, {});
  const url = new URL(req.url);
  const key = req.method + " " + url.pathname;
  let body: Record<string, unknown> = {};
  if (req.method === "POST") {
    const raw = await req.text();
    need(raw.length < 10_000, "Demasiado grande", 413);
    try { body = JSON.parse(raw || "{}") ?? {}; }
    catch { throw new ApiError(400, "JSON no válido"); }
    need(typeof body === "object" && !Array.isArray(body), "JSON no válido");
  }

  // Public registration. The unique constraint is the final concurrency guard.
  if (key === "POST /register") {
    const name = text(body.name, 30, 3);
    const password = text(body.password, 200, 12);
    const salt = randomBytes(16).toString("hex");
    const { data: user, error } = await db.from("users")
      .insert({ name, salt, hash: hashPassword(password, salt) })
      .select("id").single();
    if (error?.code === "23505") throw new ApiError(400, "Nombre en uso");
    if (error) throw error;
    return json(200, await session(Number(user.id)));
  }

  // Login preserves the original scrypt verification. Durable, distributed
  // rate limiting is a prerequisite for production deployment.
  if (key === "POST /login") {
    const name = text(body.name, 30);
    const password = text(body.password, 200);
    const { data: user, error } = await db.from("users")
      .select("id,salt,hash").eq("name", name).maybeSingle();
    if (error) throw error;
    const salt = user?.salt ?? "-";
    const candidate = Buffer.from(hashPassword(password, salt), "hex");
    const expected = Buffer.from(user?.hash ?? "00".repeat(64), "hex");
    const valid = candidate.length === expected.length && timingSafeEqual(candidate, expected);
    need(user && valid, "Credenciales no válidas", 401);
    return json(200, await session(Number(user.id)));
  }

  const { user, tokenHash } = await authenticatedUser(req);

  if (key === "POST /logout") {
    const { error } = await db.from("sessions").delete()
      .eq("token", tokenHash).eq("user", user.id);
    if (error) throw error;
    return json(200, { ok: true });
  }

  if (key === "GET /me") {
    const [
      { data: evidence, error: evidenceError },
      { data: membership, error: membershipError },
      { data: invitations, error: invitationError },
    ] = await Promise.all([
      db.from("evidence").select("type,specialty,url,status,xp,season")
        .eq("user", user.id),
      db.from("members").select("clan,role").eq("user", user.id).maybeSingle(),
      db.from("requests").select("clan").eq("user", user.id).eq("kind", "invite"),
    ]);
    if (evidenceError) throw evidenceError;
    if (membershipError) throw membershipError;
    if (invitationError) throw invitationError;
    const xp = (evidence ?? []).filter(e => e.status === "approved")
      .reduce((sum, e) => sum + Number(e.xp ?? 0), 0);
    return json(200, {
      id: user.id, name: user.name, bio: user.bio, xp,
      level: Math.floor(Math.sqrt(xp / 100)) + 1,
      clan: membership ?? null, history: evidence ?? [],
      invitations: invitations ?? [],
    });
  }

  if (key === "POST /profile") {
    const bio = text(body.bio, 500, 0);
    const { error } = await db.from("users").update({ bio }).eq("id", user.id);
    if (error) throw error;
    return json(200, { ok: true });
  }

  // Do not silently emulate unported routes. The frontend must not be pointed
  // at this prototype until all 20 routes have parity and passing tests.
  throw new ApiError(404, "Ruta no implementada en esta fase");
}

Deno.serve(async (req: Request) => {
  try {
    return await handle(req);
  } catch (error) {
    if (error instanceof ApiError) return json(error.status, { error: error.message });
    // Avoid leaking database, credential, or runtime details to clients.
    console.error("ISLARYX API prototype error", error);
    return json(500, { error: "Error interno" });
  }
});
