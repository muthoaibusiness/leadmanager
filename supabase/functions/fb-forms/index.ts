// fb-forms: the Facebook Page's Lead Ads forms, for Admin > Facebook Leads > Add form.
// The browser cannot hold the Page token, so it asks here: this function reads the
// Page's forms from Meta with FB_PAGE_ACCESS_TOKEN (the secret fb-leads already uses)
// and answers id, name, status, created time and lead count, newest first. Nothing is written.
//
// Deploy:  npx supabase functions deploy fb-forms
// Secrets: FB_PAGE_ACCESS_TOKEN (shared with fb-leads)
//
// Only a signed-in account that may open Facebook Leads (hasFeature 'fbleads', or Master) is answered.

import { verifiedActor, actorDepsFromEnv, ActorError } from "../_shared/actor.ts";
import { hasFeature } from "../_shared/access-rules.js";

const GRAPH = "https://graph.facebook.com/v26.0";
const CORS = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const actorDeps = actorDepsFromEnv((k) => Deno.env.get(k));

type Form = { id: string; name: string; status: string; created_time: string; leads_count: number | null };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);

  try {
    const me = await verifiedActor(req, actorDeps);
    if (me.role !== "MASTER" && !hasFeature(me, "fbleads")) return json({ ok: false, error: "Not allowed" }, 403);
  } catch (e) {
    if (e instanceof ActorError) return json({ ok: false, error: e.message }, e.status);
    return json({ ok: false, error: "Sign-in check failed" }, 503);
  }

  const token = Deno.env.get("FB_PAGE_ACCESS_TOKEN") ?? "";
  if (!token) return json({ ok: false, error: "FB_PAGE_ACCESS_TOKEN is not set" }, 503);
  const hide = (s: string) => s.split(token).join("[redacted]");

  // A Page token's "me" is the Page itself. Paged by Meta; a Page rarely has more than a few hundred forms.
  const forms: Form[] = [];
  let url: string | null = `${GRAPH}/me/leadgen_forms?fields=id,name,status,created_time,leads_count&limit=100`;
  try {
    for (let page = 0; url && page < 10; page++) {
      const r: Response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return json({ ok: false, error: `Facebook refused (${r.status}): ${hide(String(j?.error?.message ?? "")).slice(0, 200)}` }, 502);
      for (const f of Array.isArray(j.data) ? j.data : []) {
        forms.push({ id: String(f.id), name: String(f.name ?? ""), status: String(f.status ?? ""), created_time: String(f.created_time ?? ""), leads_count: typeof f.leads_count === "number" ? f.leads_count : null });
      }
      url = typeof j?.paging?.next === "string" ? j.paging.next.replace(/([?&])access_token=[^&]*&?/, "$1") : null;
    }
  } catch (e) {
    return json({ ok: false, error: `Could not reach Facebook: ${hide(e instanceof Error ? e.message : "error")}` }, 502);
  }
  forms.sort((a, b) => (b.created_time || "").localeCompare(a.created_time || ""));
  return json({ ok: true, forms });
});
