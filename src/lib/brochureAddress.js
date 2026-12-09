// Reads a project's address (and a map link, when the brochure carries one) out of the text of
// its brochure. Pure functions: no DOM, no pdf.js, so they run in a test and on the phone.
//
// Brochures put the address on the contact page near the end ("Project Address: Plot 12, Road 4,
// Block C, Bashundhara R/A, Dhaka") or beside a map. A label ("Address", "Location", "Site") is the
// reliable sign; without one, a line that names a road/block/plot and a city is taken. A brochure
// whose pages are pictures has no text layer: its pages are read with OCR first (shopDocs.js).

const LABEL = /^(?:project\s+|site\s+|office\s+|our\s+)?(?:address|location|site)\s*[:\-–—]?\s*(.*)$/i;
// A line that starts the next field, so the address stops before it.
const FIELD = /^[A-Za-z][A-Za-z ./&-]{1,30}\s*:\s*\S/; // another "Label : value" line starts the next field
const STOP = /^(?:phone|tel|call|mobile|cell|hotline|e-?mail|mail|web|website|www|follow|facebook|contact|sales|email|fax|whatsapp|rera|handover|completion|total|land\s+area|storey|storied|facing|apartment\s+size|unit\s+size)\b|@|https?:\/\/|^\+?\d[\d\s\-()]{7,}$/i;
const ROAD = /\b(road|rd\.?|avenue|ave\.?|lane|street|st\.|block|sector|plot|house|holding|bazar|bazaar|chowrasta|more|mor|sarak|r\/a|residential\s+area)\b/i;
const CITY = /\b(dhaka|dhanmondi|gulshan|banani|baridhara|uttara|bashundhara|mirpur|mohammadpur|motijheel|khilgaon|badda|rampura|tejgaon|chattogram|chittagong|sylhet|khulna|rajshahi|barishal|barisal|rangpur|mymensingh|cumilla|comilla|narayanganj|gazipur|savar|purbachal|keraniganj|bangladesh)\b/i;

const clean = (s) => String(s || '').replace(/[•●▪·|]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s:,\-–—]+|[\s,;:.\-–—]+$/g, '').trim();
const isStop = (l) => !l || STOP.test(l.trim()) || FIELD.test(l.trim());

function fromLabel(lines) {
  for (let i = 0; i < lines.length; i++) {
    const m = LABEL.exec(lines[i].trim());
    if (!m) continue;
    const parts = [];
    if (clean(m[1])) parts.push(clean(m[1]));
    // The address often runs on to the next one or two lines.
    for (let j = i + 1; j < lines.length && parts.length < 3; j++) {
      const l = lines[j].trim();
      if (isStop(l) || LABEL.test(l)) break;
      parts.push(clean(l));
    }
    const text = clean(parts.join(', ').replace(/,\s*,/g, ','));
    // "Location" is also a heading ("Location Advantage"): a real address names a place or a road.
    if (text.length >= 10 && text.length <= 220 && (CITY.test(text) || ROAD.test(text))) return text;
  }
  return '';
}

function fromShape(lines) {
  for (let i = 0; i < lines.length; i++) {
    const l = clean(lines[i]);
    if (l.length < 15 || l.length > 200 || isStop(l)) continue;
    if (ROAD.test(l) && CITY.test(l) && /[A-Za-z]/.test(l)) return l;
  }
  return '';
}

// `pages`: the brochure's page texts, one string per page, lines split by "\n".
// Newest page first, because the contact page is at the back.
// `labelOnly`: stop at a labelled address ("Project Address: …"), without the looser guess by shape.
export function addressFromPages(pages, labelOnly = false) {
  const per = (pages || []).map((p) => String(p || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
  for (let i = per.length - 1; i >= 0; i--) { const a = fromLabel(per[i]); if (a) return a; }
  if (labelOnly) return '';
  for (let i = per.length - 1; i >= 0; i--) { const a = fromShape(per[i]); if (a) return a; }
  return '';
}

const MAP_URL = /https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|(?:www\.)?openstreetmap\.org)[^\s"'<>)\]]*/i;

// A Google Maps (or similar) link, from the page text or the PDF's link annotations.
export function mapLinkFrom(texts, urls = []) {
  for (const u of urls || []) if (MAP_URL.test(u || '')) return String(u).match(MAP_URL)[0];
  for (const t of texts || []) { const m = MAP_URL.exec(t || ''); if (m) return m[0].replace(/[.,;]+$/, ''); }
  return '';
}
