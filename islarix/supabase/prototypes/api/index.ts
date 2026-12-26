// ISLARYX Supabase Edge API — isolated prototype, NOT DEPLOYED.
// All original HTTP routes are represented. Compound writes use PostgreSQL RPCs
// defined by migrations 202612260001 and 202612260002.
// Before deployment: run parity/concurrency tests and benchmark scrypt CPU.
//
// Required server-only Edge secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// Optional: ORIGIN (exact allowed frontend origin). Never commit secrets.

import { createClient } from "npm:@supabase/supabase-js@2";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!supabaseUrl || !serviceKey) throw new Error("Missing server-side Supabase configuration");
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
const json = (status: number, data: unknown) => new Response(JSON.stringify(data), {
  status, headers: { ...corsHeaders, "content-type": "application/json; charset=utf-8" },
});

class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
function need(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new ApiError(status, message);
}
const text = (v: unknown, max: number, min = 1) => {
  need(typeof v === "string" && v.trim().length >= min && v.trim().length <= max, "Texto no válido");
  return (v as string).trim();
};
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const passwordHash = (password: string, salt: string) => scryptSync(password, salt, 64).toString("hex");
const SPEC: Record<string, string[]> = {
  offensive: ["Penetration Testing", "Red Team", "Exploit Development", "Web Security", "Adversary Simulation"],
  defensive: ["SOC", "DFIR", "Threat Hunting", "Blue Team", "Incident Response"],
};
const XP: Record<string, number> = { github: 100, lab: 50, certification: 200, challenge: 75, contribution: 80, assessment: 150 };
const RANK: Record<string, number> = { member: 1, specialist: 2, commander: 3, leader: 4 };
const season = () => {
  const d = new Date();
  return `${d.getUTCFullYear()}-T${Math.floor(d.getUTCMonth() / 3) + 1}`;
};
function dbError(error: any): never {
  if (error?.code === "23505") throw new ApiError(400, "Nombre o registro ya existente");
  if (error?.code === "23503") throw new ApiError(404, "Registro relacionado inexistente");
  if (error?.code === "P0001") {
    const m = String(error.message ?? "");
    const status = /inexistente|No encontrada|No hay (invitación|solicitud)/i.test(m) ? 404
      : /Sin permiso|Conflicto de interés|Faltan méritos/i.test(m) ? 403 : 400;
    throw new ApiError(status, m);
  }
  throw error;
}
async function result<T>(query: PromiseLike<{ data: T; error: any }>): Promise<T> {
  const { data, error } = await query;
  if (error) dbError(error);
  return data;
}
async function rpc<T = any>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) dbError(error);
  return data as T;
}
async function session(userId: number) {
  const token = randomBytes(32).toString("hex");
  const { error } = await db.from("sessions").insert({
    token: sha(token), user: userId, expires: Date.now() + 7 * 864e5,
  });
  if (error) dbError(error);
  return { token };
}
async function authenticatedUser(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  need(token.length > 0, "Inicia sesión", 401);
  const s = await result(db.from("sessions").select("user")
    .eq("token", sha(token)).gt("expires", Date.now()).maybeSingle());
  need(s, "Inicia sesión", 401);
  const user = await result(db.from("users").select("id,name,bio,reviewer")
    .eq("id", s.user).maybeSingle());
  need(user, "Inicia sesión", 401);
  return { user, tokenHash: sha(token) };
}
async function member(userId: number, min = "member") {
  const m = await result(db.from("members").select("clan,role").eq("user", userId).maybeSingle());
  need(m && (RANK[m.role] ?? 0) >= RANK[min], "Sin permiso", 403);
  return m;
}
async function logEvent(clan: number, user: number, what: string) {
  await result(db.from("events").insert({ clan, user, what, at: Date.now() }));
}
async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return json(200, {});
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/$/, "") || "/";
  const key = req.method + " " + path;
  let b: Record<string, any> = {};
  if (req.method === "POST") {
    const raw = await req.text();
    need(raw.length < 10_000, "Demasiado grande", 413);
    try { b = JSON.parse(raw || "{}") ?? {}; } catch { throw new ApiError(400, "JSON no válido"); }
    need(typeof b === "object" && !Array.isArray(b), "JSON no válido");
  }

  // Public routes
  if (key === "POST /register") {
    const name = text(b.name, 30, 3), password = text(b.password, 200, 12);
    const salt = randomBytes(16).toString("hex");
    const user = await result(db.from("users").insert({ name, salt, hash: passwordHash(password, salt) })
      .select("id").single());
    return json(200, await session(Number(user.id)));
  }
  if (key === "POST /login") {
    const name = text(b.name, 30), password = text(b.password, 200);
    const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const keyHash = sha(forwarded + "|" + name);
    const allowed = await rpc<boolean>("islaryx_login_allowed", { p_key: keyHash });
    need(allowed, "Demasiados intentos, espera 15 minutos", 429);
    const user = await result(db.from("users").select("id,salt,hash").eq("name", name).maybeSingle());
    const salt = user?.salt ?? "-";
    const candidate = Buffer.from(passwordHash(password, salt), "hex");
    const expected = Buffer.from(user?.hash ?? "00".repeat(64), "hex");
    const valid = candidate.length === expected.length && timingSafeEqual(candidate, expected);
    if (!user || !valid) {
      await rpc("islaryx_login_failure", { p_key: keyHash });
      throw new ApiError(401, "Credenciales no válidas");
    }
    await rpc("islaryx_login_success", { p_key: keyHash });
    return json(200, await session(Number(user.id)));
  }

  const { user, tokenHash } = await authenticatedUser(req);
  const uid = Number(user.id);

  if (key === "POST /logout") {
    await result(db.from("sessions").delete().eq("token", tokenHash).eq("user", uid));
    return json(200, { ok: true });
  }
  if (key === "GET /me") {
    const [evidence, membership, invitations] = await Promise.all([
      result(db.from("evidence").select("type,specialty,url,status,xp,season").eq("user", uid)),
      result(db.from("members").select("clan,role").eq("user", uid).maybeSingle()),
      result(db.from("requests").select("clan").eq("user", uid).eq("kind", "invite")),
    ]);
    const xp = (evidence ?? []).filter((e: any) => e.status === "approved")
      .reduce((sum: number, e: any) => sum + Number(e.xp ?? 0), 0);
    return json(200, { id: uid, name: user.name, bio: user.bio, xp,
      level: Math.floor(Math.sqrt(xp / 100)) + 1, clan: membership ?? null,
      history: evidence ?? [], invitations: invitations ?? [] });
  }
  if (key === "POST /profile") {
    await result(db.from("users").update({ bio: text(b.bio, 500, 0) }).eq("id", uid));
    return json(200, { ok: true });
  }

  if (key === "POST /clans") {
    const name = text(b.name, 30, 3);
    need(b.side === "offensive" || b.side === "defensive", "Bando no válido");
    const id = await rpc<number>("islaryx_create_clan", { p_user: uid, p_name: name, p_side: b.side });
    return json(200, { id: Number(id) });
  }
  if (key === "GET /clan") {
    const m = await member(uid);
    const [clan, total, members, towers, missions, requests, history] = await Promise.all([
      result(db.from("clans").select("*").eq("id", m.clan).single()),
      result(db.from("evidence").select("xp").eq("clan", m.clan).eq("status", "approved")),
      result(db.from("members").select("user,role").eq("clan", m.clan)),
      result(db.from("evidence").select("specialty,xp").eq("clan", m.clan).eq("status", "approved")),
      result(db.from("missions").select("*").eq("clan", m.clan)),
      result(db.from("requests").select("user").eq("clan", m.clan).eq("kind", "join")),
      result(db.from("events").select("user,what,at").eq("clan", m.clan).order("id", { ascending: false }).limit(50)),
    ]);
    const xp = (total ?? []).reduce((s: number, e: any) => s + Number(e.xp), 0);
    const grouped = new Map<string, { specialty: string; evidences: number; xp: number }>();
    for (const e of towers ?? []) {
      const row = grouped.get(e.specialty) ?? { specialty: e.specialty, evidences: 0, xp: 0 };
      row.evidences++; row.xp += Number(e.xp); grouped.set(e.specialty, row);
    }
    const memberIds = (members ?? []).map((x: any) => Number(x.user));
    const memberUsers = memberIds.length
      ? await result(db.from("users").select("id,name").in("id", memberIds))
      : [];
    const memberNames = new Map((memberUsers ?? []).map((x: any) => [Number(x.id), x.name]));
    const missionRows = await Promise.all((missions ?? []).map(async (mission: any) => {
      const progressRows = await result(db.from("evidence").select("id")
        .eq("clan", m.clan).eq("specialty", mission.specialty).eq("status", "approved").gte("submitted_at", mission.at));
      return { ...mission, progress: progressRows?.length ?? 0 };
    }));
    return json(200, { ...clan, xp, level: Math.floor(Math.sqrt(xp / 100)) + 1,
      members: (members ?? []).map((x: any) => ({ id: Number(x.user), name: memberNames.get(Number(x.user)), role: x.role })),
      towers: [...grouped.values()].map(t => ({ ...t, level: Math.floor(Math.sqrt(t.xp / 100)) + 1 })),
      missions: missionRows, requests: requests ?? [], history: history ?? [] });
  }
  if (key === "POST /join") {
    await rpc("islaryx_join", { p_user: uid, p_clan: Number(b.clan) });
    return json(200, { ok: true });
  }
  if (key === "POST /invite") {
    const m = await member(uid, "commander");
    const target = Number(b.user);
    need(Number.isSafeInteger(target) && target > 0, "Usuario no válido");
    const exists = await result(db.from("users").select("id").eq("id", target).maybeSingle());
    need(exists, "Usuario inexistente", 404);
    await result(db.from("requests").upsert({ user: target, clan: m.clan, kind: "invite" },
      { onConflict: "user,clan", ignoreDuplicates: true }));
    return json(200, { ok: true });
  }
  if (key === "POST /accept-invite") {
    await rpc("islaryx_accept_request", { p_actor: uid, p_target: uid, p_clan: Number(b.clan), p_kind: "invite" });
    return json(200, { ok: true });
  }
  if (key === "POST /accept-request") {
    const m = await member(uid, "commander");
    await rpc("islaryx_accept_request", { p_actor: uid, p_target: Number(b.user), p_clan: m.clan, p_kind: "join" });
    return json(200, { ok: true });
  }
  if (key === "POST /expel") {
    await rpc("islaryx_expel", { p_actor: uid, p_target: Number(b.user) });
    return json(200, { ok: true });
  }
  if (key === "POST /leave") {
    await rpc("islaryx_leave", { p_user: uid });
    return json(200, { ok: true });
  }
  if (key === "POST /role") {
    await rpc("islaryx_set_role", { p_actor: uid, p_target: Number(b.user), p_role: b.role });
    return json(200, { ok: true });
  }

  if (key === "POST /evidence") {
    const m = await member(uid);
    const clan = await result(db.from("clans").select("side").eq("id", m.clan).single());
    need(Object.hasOwn(XP, b.type) && SPEC[clan.side]?.includes(b.specialty), "Tipo o especialidad no válidos");
    const evidenceUrl = text(b.url, 300);
    need(URL.canParse(evidenceUrl) && evidenceUrl.startsWith("https://"), "Se requiere un enlace https");
    const now = Date.now();
    const inserted = await result(db.from("evidence").insert({
      user: uid, clan: m.clan, type: b.type, specialty: b.specialty,
      url: evidenceUrl, at: now, submitted_at: now,
    }).select("id").single());
    return json(200, { id: Number(inserted.id) });
  }
  if (key === "GET /review") {
    need(user.reviewer, "Sin permiso", 403);
    const pending = await result(db.from("evidence").select("*").eq("status", "pending"));
    return json(200, pending ?? []);
  }
  if (key === "POST /review") {
    need(user.reviewer, "Sin permiso", 403);
    need(typeof b.approve === "boolean", "Decisión no válida");
    await rpc("islaryx_review", { p_reviewer: uid, p_evidence: Number(b.id), p_approve: b.approve });
    return json(200, { ok: true });
  }
  if (key === "POST /missions") {
    const m = await member(uid, "commander");
    const clan = await result(db.from("clans").select("side").eq("id", m.clan).single());
    need(SPEC[clan.side]?.includes(b.specialty) && Number.isInteger(b.goal) && b.goal > 0 && b.goal <= 100, "Misión no válida");
    const inserted = await result(db.from("missions").insert({
      clan: m.clan, title: text(b.title, 80), specialty: b.specialty, goal: b.goal, at: Date.now(),
    }).select("id").single());
    return json(200, { id: Number(inserted.id) });
  }
  if (key === "GET /messages") {
    const m = await member(uid);
    const messages = await result(db.from("messages").select("user,body,at").eq("clan", m.clan)
      .order("id", { ascending: false }).limit(100));
    return json(200, messages ?? []);
  }
  if (key === "POST /messages") {
    const m = await member(uid);
    await result(db.from("messages").insert({ clan: m.clan, user: uid, body: text(b.body, 1000), at: Date.now() }));
    return json(200, { ok: true });
  }
  if (key === "GET /rankings") {
    const byClans = url.searchParams.get("by") === "clans";
    let query = db.from("evidence").select("xp,user,clan,specialty,season").eq("status", "approved");
    const specialty = url.searchParams.get("specialty"), period = url.searchParams.get("season"), side = url.searchParams.get("side");
    if (specialty) query = query.eq("specialty", specialty);
    if (period) query = query.eq("season", period);
    const rows = await result(query);
    let selected = rows ?? [];
    if (side) {
      const clans = await result(db.from("clans").select("id").eq("side", side));
      const allowed = new Set((clans ?? []).map((c: any) => Number(c.id)));
      selected = selected.filter((e: any) => allowed.has(Number(e.clan)));
    }
    const totals = new Map<number, number>();
    for (const e of selected) {
      const id = Number(byClans ? e.clan : e.user);
      totals.set(id, (totals.get(id) ?? 0) + Number(e.xp));
    }
    const ids = [...totals.keys()];
    if (!ids.length) return json(200, []);
    const table = byClans ? "clans" : "users";
    const entities = await result(db.from(table).select("id,name").in("id", ids));
    const names = new Map((entities ?? []).map((e: any) => [Number(e.id), e.name]));
    const ranking = [...totals.entries()].map(([id, xp]) => ({ name: names.get(id), xp }))
      .sort((a, b) => b.xp - a.xp).slice(0, 100);
    return json(200, ranking);
  }

  throw new ApiError(404, "No existe");
}

Deno.serve(async (req: Request) => {
  try { return await handle(req); }
  catch (error) {
    if (error instanceof ApiError) return json(error.status, { error: error.message });
    console.error("ISLARYX API prototype error", error);
    return json(500, { error: "Error interno" });
  }
});
