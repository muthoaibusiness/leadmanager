// Brochure fetch (Deno-free): which URLs the function may read, and what counts
// as a PDF. A project's brochure is often a link (the company site, Google
// Drive). The browser cannot read those (no CORS), so the signed-in manager's
// browser asks the `brochure-fetch` function, which reads the file and returns
// its bytes. The function is an open door to the internet, so it only follows
// public https URLs and never a private or local address.
import { isBlockedAddress } from "./trainer-model.ts";

export const MAX_PDF_BYTES = 64 * 1024 * 1024; // brochures are big; the floor-plan file made from one is small
export const MAX_HOPS = 4;
const BLOCKED_HOSTS = /(^|\.)(localhost|local|internal|localdomain|home\.arpa)$|^metadata(\.google\.internal)?$/;

export type UrlCheck = { ok: true; url: string; host: string } | { ok: false; error: string };

// A Google Drive file link is read as its direct download; any other link as it is.
export function directUrl(raw: string): string {
  const m = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})/.exec(raw) || /docs\.google\.com\/(?:document|presentation)\/d\/([\w-]{10,})/.exec(raw);
  return m ? `https://drive.google.com/uc?export=download&id=${m[1]}` : raw;
}

export function checkUrl(raw: unknown): UrlCheck {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 2000) return { ok: false, error: "A link is required" };
  let u: URL;
  try { u = new URL(directUrl(raw.trim())); } catch { return { ok: false, error: "That is not a valid link" }; }
  if (u.protocol !== "https:") return { ok: false, error: "Only https links can be read" };
  if (u.username || u.password) return { ok: false, error: "Links with a login are not allowed" };
  if (u.port && u.port !== "443") return { ok: false, error: "Only the default https port is allowed" };
  const host = u.hostname.toLowerCase().replace(/\.+$/, "");
  if (BLOCKED_HOSTS.test(host) || isBlockedAddress(host)) return { ok: false, error: "That address is not allowed" };
  return { ok: true, url: u.href, host };
}

export const isPdf = (bytes: Uint8Array) =>
  bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
