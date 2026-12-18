// Filoguidato: credit packs paid through Stripe Payment Links.
// /webhook  Stripe -> records a paid checkout session (signature checked with STRIPE_WEBHOOK_SECRET)
// /claim    game  -> hands out the credits of a paid session once
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const PACKS: Record<string, number> = {
  plink_1UmD1JL7UuPmtxFHZYOFvfCZ: 100000,
  plink_1UmD1UL7UuPmtxFH1Zm0ERF5: 600000,
  plink_1UmD1VL7UuPmtxFHcSZiQjms: 1500000,
  plink_1UmD1VL7UuPmtxFH0KB6DKy8: 4000000,
};
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

async function hmacHex(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEq(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function verify(raw: string, header: string, secret: string) {
  let t = "";
  const v1: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=");
    if (k === "t") t = v;
    else if (k === "v1" && v) v1.push(v);
  }
  if (!t || !v1.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const expected = await hmacHex(secret, `${t}.${raw}`);
  return v1.some((v) => safeEq(v, expected));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const path = new URL(req.url).pathname;

  if (path.endsWith("/webhook") && req.method === "POST") {
    const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
    if (!secret) return json({ error: "not configured" }, 500);
    const raw = await req.text();
    if (!(await verify(raw, req.headers.get("stripe-signature") || "", secret))) return json({ error: "bad signature" }, 400);
    const ev = JSON.parse(raw);
    const s = ev?.data?.object;
    if ((ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") && s && s.payment_status === "paid") {
      const credits = PACKS[s.payment_link];
      if (credits) {
        const { error } = await db().from("filoguidato_purchases").upsert(
          { session_id: s.id, payment_link: s.payment_link, credits, amount_total: s.amount_total, currency: s.currency, player: s.client_reference_id || null },
          { onConflict: "session_id", ignoreDuplicates: true },
        );
        if (error) return json({ error: "db" }, 500);
      }
    }
    return json({ received: true });
  }

  if (path.endsWith("/claim") && req.method === "POST") {
    let body: { session_id?: string } = {};
    try { body = await req.json(); } catch { return json({ error: "bad request" }, 400); }
    const sid = String(body.session_id || "");
    if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(sid)) return json({ error: "invalid session" }, 400);
    const c = db();
    const { data, error } = await c.from("filoguidato_purchases").update({ claimed_at: new Date().toISOString() }).eq("session_id", sid).is("claimed_at", null).select("credits").maybeSingle();
    if (error) return json({ error: "db" }, 500);
    if (data) return json({ credits: data.credits });
    const { data: row } = await c.from("filoguidato_purchases").select("claimed_at").eq("session_id", sid).maybeSingle();
    if (row) return json({ already: true });
    return json({ pending: true }, 202);
  }

  return json({ error: "not found" }, 404);
});
