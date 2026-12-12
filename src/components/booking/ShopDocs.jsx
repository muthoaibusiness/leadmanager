import { useEffect, useRef, useState } from 'react';
import Mi from './Ic.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { saveProject } from '../../lib/projects.js';
import { getProperty, normalizePhone } from '../../lib/db.js';
import {
  DOCS, DSTAGE, docReady, docState, stageOf, genText, fileKind,
  uploadKitFile, approveKit, addShopLog, buildProjectFloorPlans, locationMessage, docKey, absUrl,
  readBrochure, readBrochureDetails, applyBrochureDetails, buildProjectMap,
} from '../../lib/shopDocs.js';
import { loadWaProjects, matchWaProject } from '../../lib/projectSend.js';
import { waAccountFor, waConversationForLead, waSendMessage, waRetry, WA_ACCOUNT_LABEL } from '../../lib/wa.js';
import { fmtAgo } from '../../lib/helpers.js';
import DocViewer from './DocViewer.jsx';
import FloorPlanPicker from './FloorPlanPicker.jsx';

// The shop panel's Documents and History tabs. Documents: the kit by stage, a
// dot per item (ready / draft / missing), view, upload (management) and a send
// box. "Send" goes out through Wasender (the same relay as Conversations) from
// the number the customer already chats with, Eyad's or Dubai's, and is logged
// in History. State comes from useShopDocs (the parent keeps the
// "4/16" count in the tab itself).

const GAP_MS = 10000; // Wasender allows 1 message / 5 s per number; 5.5 to 6 s was still refused
const canManage = (u) => u?.role === 'MANAGEMENT' || u?.role === 'MASTER';
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const mask = (c) => (/@/.test(c) ? c.replace(/^(.).*(@.*)$/, '$1•••$2') : c.length > 6 ? c.slice(0, 3) + '•••' + c.slice(-3) : c);

export function DocsTab({ project, shop, floorName, store, client: picked }) {
  const { user, showToast, waSettings, refreshDB } = useApp();
  const { lib, missing, loaded, cid, reload } = store;
  const stage = stageOf(shop);
  const first = (d) => docReady(d, lib, project) && (d.stage === stage || (stage !== 'pre' && d.stage === 'pre' && d.t === 'gen'));
  // The ticked set follows the shop; a pick made by hand is kept until the shop changes.
  const [pick, setPick] = useState({ code: null, set: new Set() });
  const sel = pick.code === shop.code ? pick.set : new Set(DOCS.filter(first).map(d => d.k));
  const setSel = (s) => setPick({ code: shop.code, set: s });
  const [view, setView] = useState(null);
  // Who it is for comes from the customer picked above the tabs.
  const client = picked?.name || shop.clientName || '';
  const [from, setFrom] = useState(''); // which WhatsApp number this customer is answered from
  useEffect(() => {
    let dead = false;
    if (picked?.phone) waAccountFor(picked, user).then(a => { if (!dead) setFrom(a); });
    return () => { dead = true; };
  }, [picked, user]);
  const fromLabel = picked?.phone && from ? WA_ACCOUNT_LABEL[from] : '';
  const [busy, setBusy] = useState(false);
  const file = useRef(null);
  const upKey = useRef(null);
  const manage = canManage(user);

  // Cut the floor-plan pages out of a brochure (a link, an uploaded file URL or the PDF File) and
  // save them as this project's Floor plans document. A brochure whose pages are pictures has no
  // text to find them by, so the manager is shown its pages to tick (FloorPlanPicker).
  const [building, setBuilding] = useState('');
  const [picker, setPicker] = useState(null); // { source, kind }: the brochure being picked from, for the floor plans or the map page
  const makePlans = async (source, lead = '', only = null) => {
    let head = lead;
    try {
      setBuilding('Reading the brochure…');
      // A link is read once (the server fetches it) and both jobs use that copy.
      const pdf = typeof source === 'string' && !only ? await readBrochure(source) : source;
      // The brochure's own address and map link fill what the project lacks (never over typed values).
      if (!only) {
        const got = await readBrochureDetails(pdf, setBuilding).then(d => applyBrochureDetails(getProperty(project.id) || project, d, saveProject)).catch(() => []);
        if (got.length) { refreshDB(); head = `${lead}Brochure ${got.join(' and ')} added to the project. `; }
      }
      const n = await buildProjectFloorPlans(cid, project, pdf, user, (i, t) => setBuilding(`Drawing floor plan ${Math.min(i + 1, t)} of ${t}…`), only);
      // The location map page, when a page's heading says "map" (a brochure of pictures is picked by hand).
      const mapped = !only && !lib.locmap?.url ? await buildProjectMap(cid, project, pdf, user).then(() => true).catch(() => false) : false;
      reload();
      showToast(`${head}Floor plans document created from the brochure (${n} pages)${mapped ? ' and its map picture' : ''}`, 'ok');
    } catch (err) {
      if (err.code === 'NO_PLAN_PAGES' && !only) { setPicker({ source, kind: 'plans' }); showToast(`${head}No page says "floor plan" in text. Tick the floor-plan pages.`, 'ok'); }
      else showToast(`${head}Floor plans not created: ${err.message || err}`, 'err');
    } finally { setBuilding(''); }
  };

  // The location map picture, cut from the brochure page that shows it (a manual pick for picture-only brochures).
  const makeMap = async (source, only = null) => {
    try {
      setBuilding('Reading the brochure…');
      const page = await buildProjectMap(cid, project, source, user, only);
      reload();
      showToast(`Map picture saved from brochure page ${page}`, 'ok');
    } catch (err) {
      if (err.code === 'NO_MAP_PAGE' && !only) { setPicker({ source, kind: 'map' }); showToast('No page says "map" in text. Tick the map page.', 'ok'); }
      else showToast(`Map picture not saved: ${err.message || err}`, 'err');
    } finally { setBuilding(''); }
  };

  const ready = DOCS.filter(d => docReady(d, lib, project)).length;
  const toggle = (k) => { const s = new Set(sel); if (s.has(k)) s.delete(k); else s.add(k); setSel(s); };
  const chosen = DOCS.filter(d => sel.has(d.k) && docReady(d, lib, project));

  const upload = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || !upKey.current) return;
    const key = upKey.current;
    setBusy(true);
    const r = await uploadKitFile(cid, docKey(key, project), f, user);
    setBusy(false);
    if (!r.ok) { showToast(r.error, 'err'); return; }
    showToast('File added to the document kit', 'ok');
    // A brochure PDF also gets its floor plans cut out as their own document, automatically.
    if (key === 'brochure' && f.type === 'application/pdf') await makePlans(f, 'Brochure saved. ');
    reload();
  };
  const approve = async (k, on = true) => { setBusy(true); const ok = await approveKit(cid, docKey(k, project), user, on); setBusy(false); if (ok) { reload(); showToast(on ? 'Approved. It can now be sent to clients.' : 'Approval withdrawn.', 'ok'); } else showToast('Could not change the approval', 'err'); };

  const [sending, setSending] = useState('');
  const [sharing, setSharing] = useState(false);
  // The brochure is a link on the project (label "Brochure"); management sets it from the viewer.
  const saveBrochure = async (url) => {
    const keep = (project.media?.links || []).filter(l => !/brochure/i.test(l.label || ''));
    const r = await saveProject(project.id, { media: { ...project.media, links: url ? [...keep, { label: 'Brochure', url }] : keep } });
    if (r.ok) { refreshDB(); reload(); showToast(url ? 'Brochure link saved for this project' : 'Brochure link removed', 'ok'); } else showToast(`Not saved: ${r.error}`, 'err');
    // A new brochure link also gets its floor plans cut out as their own document.
    if (r.ok && url) await makePlans(url, 'Link saved. ');
    return r.ok;
  };
  // Management: cut the floor-plan pages out of the uploaded brochure into their own document.
  const buildPlans = async () => {
    const url = lib.brochure?.url || lib.brochure?.link;
    if (!url || building) return;
    await makePlans(url, '');
  };
  const buildMap = async () => {
    const url = lib.brochure?.url || lib.brochure?.link;
    if (!url || building) return;
    await makeMap(url);
  };
  const send = async () => {
    if (!picked?.phone || !chosen.length || sending) return;
    if (waSettings && waSettings.enabled === false) { showToast('WhatsApp chat is switched off in Chat Settings.', 'err'); return; }
    setSending('Sending…');
    const res = await waConversationForLead(picked, user);
    if (!res.ok) { setSending(''); showToast(res.error, 'err'); return; }
    const conv = res.conversation;
    const sent = [];
    const gen = chosen.filter(d => d.t === 'gen');
    const loc = locationMessage(project); // Address & map: the address and map link as text, the map picture with it
    const files = chosen.filter(d => lib[d.k]?.url || lib[d.k]?.plans || lib[d.k]?.link || (d.k === 'locmap' && loc));
    let failed = '';
    const total = (gen.length ? 1 : 0) + files.length;
    let last = 0; let n = 0;
    // Wasender account protection: one message per number every 5 seconds. In practice it
    // refuses anything under about 6 seconds, so each message waits GAP_MS after the last
    // one, and a refused message is sent once more after another wait (waRetry replaces the
    // failed bubble instead of leaving it in the chat).
    const pause = (ms) => new Promise(ok => setTimeout(ok, ms));
    const go = async (payload) => {
      const w = GAP_MS - (Date.now() - last);
      if (n && w > 0) await pause(w);
      setSending(`Sending ${++n} of ${total}…`);
      let r = await waSendMessage(waSettings, { conversation: conv, user, ...payload });
      last = Date.now();
      if (!r.ok && r.optimistic) {
        setSending(`Waiting ${Math.round(GAP_MS / 1000)}s to try again…`);
        await pause(GAP_MS);
        r = await waRetry(waSettings, r.optimistic, conv, user);
        last = Date.now();
      }
      if (!r.ok && !failed) failed = r.error || 'A message failed.';
      return r.ok;
    };
    if (gen.length) {
      const text = [`Hello ${client},`, '', project.name, ...gen.map(d => '\n' + genText(d.k, project, shop, floorName))].join('\n');
      if (await go({ type: 'text', body: text })) gen.forEach(d => sent.push(d.k));
    }
    for (const d of files) {
      const L = lib[d.k] || {};
      // Address & map: one message. With the picture, the text is its caption; without it, the text alone.
      if (d.k === 'locmap' && !L.url) { if (await go({ type: 'text', body: loc.text })) sent.push(d.k); continue; }
      if (L.link && !L.url) {
        if (await go({ type: 'text', body: `${d.n}: ${absUrl(L.link)}` })) sent.push(d.k);
        continue;
      }
      if (L.plans) {
        let all = true;
        for (const p of L.plans) if (!(await go({ type: 'image', body: `${project.name} · ${p.name}`, mediaUrl: p.url, mediaMime: p.mime, mediaName: `${p.name}.${p.mime.split('/')[1] || 'jpg'}` }))) all = false;
        if (all) sent.push(d.k);
        continue;
      }
      if (await go({ type: fileKind(L.mime), body: d.k === 'locmap' ? (loc?.text || project.name) : d.n, mediaUrl: absUrl(L.url), mediaMime: L.mime, mediaName: L.name || d.n, mediaSize: L.size })) sent.push(d.k);
    }
    const skipped = chosen.length - gen.length - files.length; // approved templates with no file yet
    if (sent.length) await addShopLog(cid, { propertyId: project.id, unitId: shop.code, kind: 'docs_sent', client, contact: mask(picked.phone), channel: `WhatsApp · ${WA_ACCOUNT_LABEL[conv.account] || conv.account}`, docs: sent }, user);
    setSending('');
    if (sent.length) reload();
    showToast(failed || `${sent.length} document${sent.length > 1 ? 's' : ''} sent to ${client} from ${WA_ACCOUNT_LABEL[conv.account]}${skipped ? ` (${skipped} have no file yet)` : ''}`, failed ? 'err' : 'ok');
  };

  // From the agent’s own WhatsApp, two ways. Files (asFiles): the browser’s share sheet carries the real files;
  // the agent picks WhatsApp and the lead’s chat. Chat (links): wa.me opens the lead’s chat with the number filled
  // in and the message typed, documents as links (a wa.me link cannot attach files). Generated documents
  // (price, payment plan, …) are always text. A project brochure with
  // no uploaded kit file uses the bot list’s bucket file (wa_projects). Logged in History like a relay send.
  const share = async (asFiles = true) => {
    if (!chosen.length || sharing) return;
    const num = picked?.phone ? String(normalizePhone(picked.phone) || '').replace(/\D/g, '') : '';
    // A share sheet cannot pick the recipient, so the lead's number is copied first: paste it in WhatsApp's search.
    if (asFiles && num && navigator.clipboard?.writeText) navigator.clipboard.writeText(num).then(() => showToast(`Number ${num} copied. Paste it in WhatsApp to pick ${client || 'the lead'}.`, 'ok')).catch(() => {});
    setSharing(true);
    try {
      const loc = locationMessage(project);
      const bot = matchWaProject(project, await loadWaProjects());
      const lines = [client ? `Hello ${client},` : 'Hello,', project.name];
      const items = []; // files: { url, name, mime }
      const sent = [];
      for (const d of chosen) {
        const L = lib[d.k] || {};
        const bucketBrochure = d.k === 'brochure' && !L.url && bot?.brochure_url ? bot.brochure_url : '';
        if (d.t === 'gen') { lines.push(`\n${genText(d.k, project, shop, floorName)}`); sent.push(d.k); }
        else if (L.plans?.length) { L.plans.forEach(x => items.push({ url: absUrl(x.url), name: `${x.name}.${(x.mime || 'image/jpeg').split('/')[1] || 'jpg'}`, mime: x.mime || 'image/jpeg' })); sent.push(d.k); }
        else if (d.k === 'locmap' && !L.url && loc) { lines.push(`\n${loc.text}`); sent.push(d.k); }
        else if (L.url || bucketBrochure) {
          const url = absUrl(L.url || bucketBrochure);
          const mime = L.mime || (/\.pdf(\?|$)/i.test(url) ? 'application/pdf' : /\.png(\?|$)/i.test(url) ? 'image/png' : /\.pdf$/i.test(L.name || '') || d.k === 'brochure' ? 'application/pdf' : 'image/jpeg');
          items.push({ url, name: L.name || `${project.name} ${d.n}.${mime === 'application/pdf' ? 'pdf' : mime.split('/')[1]}`, mime, label: d.n });
          sent.push(d.k);
        } else if (L.link) { lines.push(`\n${d.n}: ${absUrl(L.link)}`); sent.push(d.k); }
      }
      if (!sent.length) { showToast('Nothing to share yet: the selected documents have no file.', 'err'); return; }

      let done = false;
      if (asFiles && items.length && typeof navigator !== 'undefined' && navigator.canShare && navigator.share) {
        try {
          const files = await Promise.all(items.map(async it => {
            const r = await fetch(it.url);
            if (!r.ok) throw new Error('fetch');
            return new File([await r.blob()], it.name, { type: it.mime });
          }));
          if (navigator.canShare({ files })) {
            await navigator.share({ files, text: lines.join('\n') });
            done = true;
          }
        } catch (e) { if (e?.name === 'AbortError') return; /* cancelled: log nothing */ }
      }
      if (!done) {
        items.forEach(it => lines.push(`\n${it.label || it.name}: ${it.url}`));
        const win = window.open(`https://wa.me/${num}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener');
        if (!win) { showToast('The browser blocked the WhatsApp window. Allow pop-ups and try again.', 'err'); return; }
      }
      await addShopLog(cid, { propertyId: project.id, unitId: shop.code, kind: 'docs_sent', client, contact: picked?.phone ? mask(picked.phone) : '', channel: 'WhatsApp · agent’s own', docs: sent }, user);
      reload();
    } finally { setSharing(false); }
  };

  if (!loaded) return <div className="bk-hint">Loading documents…</div>;
  if (missing) return <div className="bk-taken"><Mi>info</Mi><div><b>Document kit is not set up</b><span>Apply supabase/migrations/0071_shop_docs.sql to turn it on.</span></div></div>;

  const previewDoc = view && DOCS.find(d => d.k === view);

  return (
    <div className="bkd">
      <div className="bkd-head">
        <div className="bkd-top"><b>{ready} of {DOCS.length} ready</b>
          <span className="bk-legend"><span><i className="bkd-dot ok" />Ready</span><span><i className="bkd-dot warn" />Draft</span><span><i className="bkd-dot miss" />Missing</span></span>
        </div>
        <div className="bkd-bar"><i style={{ width: `${ready / DOCS.length * 100}%` }} /></div>
      </div>

      {Object.keys(DSTAGE).map(g => (
        <div className="bkd-group" key={g}>
          <h4 className={g === stage ? 'now' : undefined}>{DSTAGE[g]}</h4>
          {DOCS.filter(d => d.stage === g).map(d => {
            const ok = docReady(d, lib, project);
            const [c, t] = docState(d, lib, project);
            const L = lib[d.k];
            return (
              <div key={d.k} className={`bkd-row${ok ? '' : ' off'}`}>
                <input type="checkbox" id={`bkd-${d.k}`} checked={sel.has(d.k) && ok} disabled={!ok} onChange={() => toggle(d.k)} />
                <label htmlFor={`bkd-${d.k}`} title={d.d}>{d.n}</label>
                <span className={`bkd-dot ${c}`} title={t} aria-label={t} />
                <span className="bkd-acts">
                  <button type="button" className="bkd-ib" title="View" aria-label={`View ${d.n}`} onClick={() => setView(d.k)}><Mi>visibility</Mi></button>
                  {manage && d.t !== 'gen' && (
                    <button type="button" className="bkd-ib" disabled={busy} title={L?.url ? 'Replace file' : 'Upload file'} aria-label={`Upload ${d.n}`}
                      onClick={() => { upKey.current = d.k; file.current?.click(); }}><Mi>upload_file</Mi></button>
                  )}
                  {manage && d.t === 'tpl' && !ok && (
                    <button type="button" className="bkd-ib" disabled={busy} title="Approve the standard text" aria-label={`Approve ${d.n}`} onClick={() => approve(d.k)}><Mi>task_alt</Mi></button>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      ))}

      {picker && <FloorPlanPicker source={picker.source} kind={picker.kind} project={project} onClose={() => setPicker(null)} onBuild={(blob, pages) => { setPicker(null); if (picker.kind === 'map') makeMap(blob, pages); else makePlans(blob, '', pages); }} />}
      {previewDoc && <DocViewer doc={previewDoc} project={project} shop={shop} floorName={floorName} entry={lib[previewDoc.k]} manage={manage} busy={busy} onApprove={(on) => approve(previewDoc.k, on)} onSaveLink={saveBrochure} brochureUrl={lib.brochure?.url || lib.brochure?.link || ''} onBuildPlans={buildPlans} onBuildMap={buildMap} building={building} onClose={() => setView(null)} />}

      <div className="bkd-send">
        {picked ? (
          <div className="bkd-to">
            <span className="bk-cap">Send to</span>
            <b>{client}</b>
            <span className="bkd-from">{picked.phone ? `${picked.phone}${fromLabel ? ` · from ${fromLabel}` : ''}` : 'No phone number'}</span>
          </div>
        ) : <div className="bk-hint">Choose a lead above to send documents.</div>}
        <button type="button" className="bk-btn primary" disabled={!chosen.length || !picked?.phone || !!sending} onClick={send}>
          {sending ? sending : chosen.length ? `Send ${chosen.length} document${chosen.length > 1 ? 's' : ''} on WhatsApp` : 'Select documents'}
        </button>
        <button type="button" className="bk-btn" disabled={!chosen.length || !!sending || sharing} onClick={() => share(true)} title="Share the real files from your WhatsApp; the lead's number is copied to paste"><Mi>attach_file</Mi> {sharing ? 'Preparing…' : 'Share files from my WhatsApp'}</button>
        <button type="button" className="bk-btn" disabled={!chosen.length || !picked?.phone || !!sending || sharing} onClick={() => share(false)} title="Opens your WhatsApp chat with this lead, documents as links"><Mi>chat</Mi> Chat with {client || 'lead'} (links)</button>
        {!manage && <div className="bk-hint">Management adds and approves the files.</div>}
      </div>
      <input ref={file} type="file" hidden accept=".pdf,image/png,image/jpeg,image/webp" onChange={upload} />
    </div>
  );
}

export function HistoryTab({ project, shop, store }) {
  const { user, showToast } = useApp();
  const { log, missing, loaded, cid, reload } = store;
  const [note, setNote] = useState('');
  const save = async () => {
    const t = note.trim();
    if (!t) return;
    const ok = await addShopLog(cid, { propertyId: project.id, unitId: shop.code, kind: 'note', note: t }, user);
    if (ok) { setNote(''); reload(); } else showToast('Could not save the note', 'err');
  };
  if (!loaded) return <div className="bk-hint">Loading history…</div>;
  if (missing) return <div className="bk-taken"><Mi>info</Mi><div><b>History is not set up</b><span>Apply supabase/migrations/0071_shop_docs.sql to turn it on.</span></div></div>;
  return (
    <div className="bkd">
      {shop.status === 'hold' && (
        <div className="bkd-banner">On hold{shop.clientName ? ` for ${shop.clientName}` : ''}{shop.holdUntil ? ` · until ${new Date(shop.holdUntil).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}` : ''}</div>
      )}
      {log.length ? (
        <ol className="bkd-tl">
          {log.map(a => (
            <li key={a.id}>
              <span className={`bkd-ki ${a.kind}`}>{a.kind === 'docs_sent' ? 'D' : 'N'}</span>
              <div>
                <div className="bkd-tl-top"><b>{a.kind === 'docs_sent' ? 'Documents sent' : 'Note'}</b><span>{fmtAgo(a.at) || when(a.at)}</span></div>
                <div className="bkd-meta">{a.client ? `${a.client} · ` : ''}{a.by}</div>
                {a.kind === 'docs_sent' && <div className="bkd-meta">{a.docs.length} documents · {a.channel}{a.contact ? ` · ${a.contact}` : ''}</div>}
                {a.note && <div className="bkd-meta">{a.note}</div>}
              </div>
            </li>
          ))}
        </ol>
      ) : <div className="bk-empty">No activity yet</div>}
      <div className="bkd-note">
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="Add a note" aria-label="Add a note" onKeyDown={e => { if (e.key === 'Enter') save(); }} />
        <button type="button" className="bk-btn" onClick={save} disabled={!note.trim()}>Save</button>
      </div>
    </div>
  );
}
