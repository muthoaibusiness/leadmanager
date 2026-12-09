// Reads a project's brochure PDF from a link and returns its bytes, so the
// browser can cut the floor plans out of it (the file's own site sends no CORS
// headers). Management / Master only.
//
// Deploy: npx supabase functions deploy brochure-fetch --no-verify-jwt
// Needs no secrets of its own. Request: POST { url } with the user's session token.
import { CORS, json } from "../_shared/wa.ts";
import { verifiedActor, actorDepsFromEnv } from "../_shared/actor.ts";
import { checkUrl, isPdf, MAX_PDF_BYTES, MAX_HOPS } from "../_shared/brochure-fetch-core.ts";
import { isBlockedAddress } from "../_shared/trainer-model.ts";

const actorDeps = actorDepsFromEnv((k) => Deno.env.get(k));

// The host's addresses must be public too, or a public name could point inside.
async function publicHost(host: string): Promise<boolean> {
  try {
    const addrs = [...await Deno.resolveDns(host, "A").catch(() => []), ...await Deno.resolveDns(host, "AAAA").catch(() => [])];
    return addrs.length > 0 && !addrs.some((a) => isBlockedAddress(String(a)));
  } catch { return false; }
}

async function readPdf(start: string): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; status: number; error: string }> {
  let link = start;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const c = checkUrl(link);
    if (!c.ok) return { ok: false, status: 400, error: c.error };
    if (!(await publicHost(c.host))) return { ok: false, status: 400, error: "That address is not allowed" };
    const res = await fetch(c.url, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 (compatible; WeproBrochure/1.0)", Accept: "application/pdf,*/*" } });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return { ok: false, status: 502, error: "The link redirected nowhere" };
      link = new URL(loc, c.url).href;
      continue;
    }
    if (!res.ok) return { ok: false, status: 502, error: `The file could not be read (HTTP ${res.status})` };
    const len = Number(res.headers.get("content-length") || 0);
    if (len > MAX_PDF_BYTES) return { ok: false, status: 413, error: "The brochure is over 64 MB" };
    const reader = res.body?.getReader();
    if (!reader) return { ok: false, status: 502, error: "The file had no content" };
    const parts: Uint8Array[] = []; let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_PDF_BYTES) { await reader.cancel(); return { ok: false, status: 413, error: "The brochure is over 64 MB" }; }
      parts.push(value);
    }
    const bytes = new Uint8Array(total); let at = 0;
    for (const p of parts) { bytes.set(p, at); at += p.length; }
    if (!isPdf(bytes)) return { ok: false, status: 415, error: "The link is not a PDF (a Drive link must be shared as 'Anyone with the link')" };
    return { ok: true, bytes };
  }
  return { ok: false, status: 502, error: "Too many redirects" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let actor;
  try { actor = await verifiedActor(req, actorDeps); }
  catch (e: any) { return json({ error: e?.message || "Sign in required" }, typeof e?.status === "number" ? e.status : 401); }
  if (!["MANAGEMENT", "MASTER"].includes(actor.role)) return json({ error: "Management only" }, 403);
  const body = await req.json().catch(() => ({}));
  const r = await readPdf(String(body?.url ?? ""));
  if (!r.ok) return json({ error: r.error }, r.status);
  return new Response(r.bytes, { headers: { ...CORS, "Content-Type": "application/pdf", "Cache-Control": "no-store" } });
});
