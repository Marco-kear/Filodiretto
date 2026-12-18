// Filoguidato: turn-based battles between two players. A room has a code, a token for each side,
// the number of the turn being played and the last turn sent (actions plus a snapshot of the battle).
// Turns 0 and 1 are the two hidden deployments, the fighting starts at turn 2.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const MAPS = new Set(["metropoli", "periferia", "porto", "industria", "steppa", "deserto", "altopiano"]);
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const rand = (n: number) => { const b = new Uint8Array(n); crypto.getRandomValues(b); return b; };
const code6 = () => [...rand(6)].map((x) => ABC[x % ABC.length]).join("");
const token = () => [...rand(18)].map((x) => x.toString(16).padStart(2, "0")).join("");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "not found" }, 404);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return json({ error: "bad request" }, 400); }
  const op = String(b.op || ""), c = db();

  if (op === "create") {
    const map = String(b.map || "metropoli"); if (!MAPS.has(map)) return json({ error: "bad map" }, 400);
    const seed = (rand(3)[0] << 16) | (rand(3)[1] << 8) | rand(3)[2], host = token();
    for (let i = 0; i < 5; i++) {
      const code = code6();
      const { error } = await c.from("filoguidato_battles").insert({ code, map, seed, host_token: host });
      if (!error) return json({ code, token: host, side: 0, map, seed });
    }
    return json({ error: "busy" }, 500);
  }

  const code = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  if (code.length !== 6) return json({ error: "bad code" }, 400);
  const { data: row, error } = await c.from("filoguidato_battles").select("*").eq("code", code).maybeSingle();
  if (error) return json({ error: "db" }, 500);
  if (!row) return json({ error: "no room" }, 404);

  if (op === "join") {
    if (row.guest_token) return json({ error: "full" }, 409);
    const guest = token();
    const { data: upd } = await c.from("filoguidato_battles").update({ guest_token: guest, updated_at: new Date().toISOString() }).eq("code", code).is("guest_token", null).select("code").maybeSingle();
    if (!upd) return json({ error: "full" }, 409);
    return json({ code, token: guest, side: 1, map: row.map, seed: row.seed });
  }

  const tok = String(b.token || "");
  const side = tok && tok === row.host_token ? 0 : tok && tok === row.guest_token ? 1 : -1;
  if (side < 0) return json({ error: "forbidden" }, 403);

  if (op === "state") return json({ turn: row.turn, joined: !!row.guest_token, data: row.data, map: row.map, seed: row.seed, side });

  if (op === "turn") {
    const t = Number(b.turn);
    if (t !== row.turn || t % 2 !== side) return json({ error: "not your turn", turn: row.turn }, 409);
    const payload = b.payload ?? null; if (JSON.stringify(payload).length > 200000) return json({ error: "too big" }, 413);
    const { data: upd } = await c.from("filoguidato_battles").update({ turn: t + 1, data: payload, updated_at: new Date().toISOString() }).eq("code", code).eq("turn", t).select("turn").maybeSingle();
    if (!upd) return json({ error: "conflict" }, 409);
    return json({ ok: true, turn: t + 1 });
  }

  return json({ error: "bad op" }, 400);
});
