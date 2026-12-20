// Inbound webhook for the official WhatsApp Business Cloud API (Meta).
//
// Callback URL (Meta app > WhatsApp > Configuration):
//   https://<project-ref>.supabase.co/functions/v1/wa-meta-webhook
// Subscribe the "messages" field. Meta calls it twice over:
//   GET   one-time check when the webhook is saved (hub.verify_token / hub.challenge)
//   POST  every inbound message and every delivery status, signed with the app secret
//
// Secrets (Edge Function secrets, never in a table):
//   META_WA_VERIFY_TOKEN  any string you choose; type the same one in Meta's "Verify token" box
//   META_WA_APP_SECRET    Meta app > Settings > Basic > App secret (signs each POST)
//   META_WA_TOKEN         the System User token (already used by wa-meta-send), to download media
//
// Deploy:  npx supabase functions deploy wa-meta-webhook --no-verify-jwt
//
// Rows land in the same tables as the Wasender mirror (wa_conversations / wa_messages)
// under account "meta", conversation id "meta:<digits>@s.whatsapp.net".

import {
  CORS, json, SUPABASE_URL, SERVICE_KEY, claimEvent, sbPatch, sbRpc, sbSelect, sbUpsert,
} from "../_shared/wa.ts";
import { verifySignature } from "../_shared/fb-leads-core.ts";

const BUCKET = "wa-media";
const GRAPH = "https://graph.facebook.com/v26.0";
const ACCOUNT = "meta";

// Meta status strings → our ladder (same as wa-webhook).
const STATUS_MAP: Record<string, string> = { sent: "SENT", delivered: "DELIVERED", read: "READ", failed: "FAILED" };
const STATUS_RANK: Record<string, number> = { PENDING: 0, SENT: 1, DELIVERED: 2, READ: 3, FAILED: 4 };

const MEDIA_KINDS = ["image", "video", "audio", "document", "sticker"] as const;
const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/3gpp": "3gp",
  "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/aac": "aac", "audio/amr": "amr", "audio/mp4": "m4a",
  "application/pdf": "pdf",
};

// Meta media links need the token and expire in minutes: resolve the media id to a URL,
// download it, and keep a durable copy in Storage. Failure is non-fatal (message still lands).
async function mirrorMedia(mediaId: string, name: string): Promise<{ url: string; mime: string; size: number }> {
  const token = Deno.env.get("META_WA_TOKEN") ?? "";
  if (!token || !mediaId) return { url: "", mime: "", size: 0 };
  try {
    const meta = await fetch(`${GRAPH}/${encodeURIComponent(mediaId)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!meta.ok) { console.error("media lookup failed", meta.status); return { url: "", mime: "", size: 0 }; }
    const info = await meta.json();
    const file = await fetch(String(info.url), { headers: { Authorization: `Bearer ${token}` } });
    if (!file.ok) { console.error("media download failed", file.status); return { url: "", mime: "", size: 0 }; }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = String(info.mime_type || file.headers.get("content-type") || "application/octet-stream");
    const safe = (name || "file").replace(/[^\w.\-]/g, "_");
    const path = `in/${Date.now()}_${crypto.randomUUID().slice(0, 8)}_${safe}`;
    const up = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
      method: "POST",
      headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": mime },
      body: bytes,
    });
    if (!up.ok) { console.error("media upload failed", up.status, await up.text()); return { url: "", mime, size: bytes.length }; }
    return { url: `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`, mime, size: bytes.length };
  } catch (e) {
    console.error("mirrorMedia error", e);
    return { url: "", mime: "", size: 0 };
  }
}

async function findLeadId(phone: string): Promise<string | null> {
  const tail = phone.slice(-9);
  if (tail.length < 8) return null;
  const rows = await sbSelect(`leads?phone=like.*${encodeURIComponent(tail)}&select=id&limit=1`);
  return rows?.[0]?.id ?? null;
}

// A number that is not a lead yet lands in preleads (WA = "Meta"), the same holding table the bots use.
// A row another channel already made is left alone; a Meta one just collects what the customer says.
// Only WA=Eyad/Jaber rows are picked up by the bots' follow-up and auto-forward jobs, so "Meta" is inert there.
// "Add to CRM as lead" then creates the lead and a trigger (migration 0080) marks this row forwarded.
const MAX_LOG = 50;
async function trackPrelead(phone: string, name: string, line: string, at: string) {
  try {
    const rows = await sbSelect(`preleads?phone=eq.${encodeURIComponent(phone)}&select=id,WA,name,message_logs&limit=1`);
    const row = rows?.[0];
    if (!row) {
      await sbUpsert("preleads", [{ phone, name: name || null, WA: "Meta", first_message_at: at, message_logs: line ? [line] : [] }], "phone");
      return;
    }
    if (row.WA !== "Meta") return;
    const logs: string[] = Array.isArray(row.message_logs) ? row.message_logs : [];
    await sbPatch("preleads", `id=eq.${encodeURIComponent(row.id)}`, {
      message_logs: line ? [...logs, line].slice(-MAX_LOG) : logs,
      ...(!row.name && name ? { name } : {}),
    });
  } catch (e) { console.error("trackPrelead error", e); }
}

async function handleMessage(m: any, contacts: any[]) {
  const phone = String(m.from ?? "").replace(/\D/g, "");
  const id = String(m.id ?? "");
  if (!phone || !id) return;
  // Replay guard: Meta retries a POST it did not get a 200 for.
  if (!(await claimEvent(`meta.message:${id}`, "meta.message"))) return;

  const profile = (contacts ?? []).find((c) => String(c?.wa_id ?? "") === m.from)?.profile?.name ?? "";
  const type: string = String(m.type ?? "text");
  const kind = (MEDIA_KINDS as readonly string[]).includes(type) ? type : "text";
  let text = "";
  let caption = "";
  let name = "";
  let mediaUrl = "", mime = "", size = 0;

  if (kind === "text") {
    text = String(m.text?.body ?? "");
  } else {
    const node = m[kind] ?? {};
    caption = String(node.caption ?? "");
    mime = String(node.mime_type ?? "");
    name = String(node.filename ?? `${kind}.${EXT[mime] ?? "bin"}`);
    const got = await mirrorMedia(String(node.id ?? ""), name);
    mediaUrl = got.url; mime = got.mime || mime; size = got.size;
  }
  // Buttons, list replies, locations, contacts: keep the readable part so the thread is not blank.
  if (kind === "text" && !text) {
    text = String(
      m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ??
      (m.location ? `📍 ${m.location.latitude},${m.location.longitude}` : "") ?? "",
    );
  }
  if (kind === "text" && !text) return; // reactions, unsupported types: nothing to show

  const convId = `${ACCOUNT}:${phone}@s.whatsapp.net`;
  const at = m.timestamp ? new Date(Number(m.timestamp) * 1000).toISOString() : new Date().toISOString();
  const existing = await sbSelect(`wa_conversations?id=eq.${encodeURIComponent(convId)}&select=id,name,lead_id,source`);
  const leadId = existing?.[0]?.lead_id ?? (await findLeadId(phone));

  await sbUpsert("wa_conversations", [{
    id: convId,
    phone,
    name: profile || existing?.[0]?.name || phone,
    lead_id: leadId,
    account: ACCOUNT,
    ...(existing?.length ? {} : { source: "WHATSAPP" }),
  }]);

  await sbUpsert("wa_messages", [{
    id, wa_id: id, conversation_id: convId, phone, account: ACCOUNT,
    direction: "IN", type: kind, body: kind === "text" ? text : "", caption,
    media_url: mediaUrl, media_mime: mime, media_name: name, media_size: size,
    status: "DELIVERED", sender_name: profile, wa_timestamp: at,
  }]);

  if (!leadId) await trackPrelead(phone, profile, String(text || caption || name || `[${kind}]`).slice(0, 500), at);

  await sbRpc("wa_bump_unread", {
    p_conv: convId, p_preview: String(text || caption || name || kind).slice(0, 180), p_at: at, p_dir: "IN",
  });
}

async function handleStatus(s: any) {
  const id = String(s?.id ?? "");
  const status = STATUS_MAP[String(s?.status ?? "").toLowerCase()];
  if (!id || !status) return;
  const rows = await sbSelect(`wa_messages?wa_id=eq.${encodeURIComponent(id)}&select=status&limit=1`);
  const prev: string | undefined = rows?.[0]?.status;
  // Only move forward; a late "sent" must not undo "read".
  if (prev && (STATUS_RANK[prev] ?? 0) >= (STATUS_RANK[status] ?? 0) && status !== "FAILED") return;
  await sbPatch("wa_messages", `wa_id=eq.${encodeURIComponent(id)}`, { status });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  // One-time check when the webhook is saved in Meta's dashboard.
  if (req.method === "GET") {
    const q = new URL(req.url).searchParams;
    const want = Deno.env.get("META_WA_VERIFY_TOKEN") ?? "";
    if (!want) return json({ error: "META_WA_VERIFY_TOKEN is not set" }, 503);
    if (q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === want) {
      return new Response(q.get("hub.challenge") ?? "", { status: 200 });
    }
    return json({ error: "Verification failed" }, 403);
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("META_WA_APP_SECRET") ?? "";
  if (!secret) return json({ error: "META_WA_APP_SECRET is not set" }, 503);
  const raw = await req.text();
  if (!(await verifySignature(raw, req.headers.get("x-hub-signature-256"), secret))) {
    return json({ error: "Bad signature" }, 401);
  }

  let body: any;
  try { body = JSON.parse(raw); } catch { return json({ error: "Invalid JSON" }, 400); }

  // Answer 200 once the request is genuine: a failure on one message must not make
  // Meta resend the whole batch.
  for (const entry of Array.isArray(body?.entry) ? body.entry : []) {
    for (const ch of Array.isArray(entry?.changes) ? entry.changes : []) {
      if (ch?.field !== "messages") continue;
      const v = ch.value ?? {};
      for (const m of Array.isArray(v.messages) ? v.messages : []) {
        try { await handleMessage(m, v.contacts ?? []); } catch (e) { console.error("message failed", e); }
      }
      for (const s of Array.isArray(v.statuses) ? v.statuses : []) {
        try { await handleStatus(s); } catch (e) { console.error("status failed", e); }
      }
    }
  }
  return json({ ok: true });
});
