// node --test — which links brochure-fetch may read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkUrl, directUrl, isPdf } from "./brochure-fetch-core.ts";

test("a public https PDF link passes", () => {
  const c = checkUrl("https://wecon.com.bd/wp-content/uploads/2025/12/Wecon-Nuznan-Profile.pdf");
  assert.equal(c.ok, true);
  assert.equal((c as any).host, "wecon.com.bd");
});

test("a Google Drive file link becomes its direct download", () => {
  assert.equal(directUrl("https://drive.google.com/file/d/1AbCdEfGhIjK_lmn/view?usp=sharing"), "https://drive.google.com/uc?export=download&id=1AbCdEfGhIjK_lmn");
  assert.equal(directUrl("https://drive.google.com/open?id=1AbCdEfGhIjK_lmn"), "https://drive.google.com/uc?export=download&id=1AbCdEfGhIjK_lmn");
});

test("local, private, plain-http and login links are refused", () => {
  for (const u of ["http://wecon.com.bd/a.pdf", "https://localhost/a.pdf", "https://127.0.0.1/a.pdf", "https://169.254.169.254/latest", "https://10.0.0.5/a.pdf",
    "https://user:pw@wecon.com.bd/a.pdf", "https://wecon.com.bd:8443/a.pdf", "ftp://wecon.com.bd/a.pdf", "not a url", "", null]) {
    assert.equal(checkUrl(u as any).ok, false, String(u));
  }
});

test("only %PDF bytes count as a PDF", () => {
  assert.equal(isPdf(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])), true);
  assert.equal(isPdf(new TextEncoder().encode("<html>")), false);
});
