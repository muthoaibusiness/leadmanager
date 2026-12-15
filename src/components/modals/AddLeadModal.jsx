import { useRef, useEffect, useState, useId } from 'react';
import Mi from '../Mi.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { getLead, addLeadFn, updLead, addAct, leadByPhone } from '../../lib/db.js';
import { SRC_LABELS, ROLES, SOURCE_OPTIONS_IA, SOURCE_OPTIONS_DEFAULT } from '../../lib/constants.js';
import { DEFAULT_COUNTRY, phoneCountry, resolvePhone } from '../../lib/phone.js';
import ProjectInterestPicker from '../ProjectInterestPicker.jsx';
import PhoneField from '../PhoneField.jsx';
import useDiscardGuard from '../../hooks/useDiscardGuard.js';
import useChanged from '../../hooks/useChanged.js';

// The countries a lead can be added from: Bangladesh, UAE (Dubai), USA, Saudi Arabia, UK, Australia.
const LEAD_COUNTRIES = ['BD', 'AE', 'US', 'SA', 'GB', 'AU'];

const leadCode = (l) => l.externalId || ('#' + String(l.id || '').slice(-6).toUpperCase());

// Everything the form holds, as one string. The copy taken when the form opens
// is the baseline isDirty() compares against — the Add Property catalog's way.
const formKey = (f) => JSON.stringify([
  f.name, f.company, f.profession, f.city, f.email,
  f.phones.map(p => p.text.trim()).filter(Boolean), f.interest, f.source, f.pending || '',
].map(v => (typeof v === 'string' ? v.trim() : v)));

// What the form opens with: blank for a new lead, the lead's values when
// editing, or null when the lead being edited is not in the cache.
const initialForm = (isEdit, panLead, defaultSource) => {
  if (!(isEdit && panLead)) {
    return { name: '', company: '', source: defaultSource, interest: '', profession: '', city: '', email: '', phones: [{ text: '', cc: DEFAULT_COUNTRY }] };
  }
  const l = getLead(panLead);
  if (!l) return null;
  return {
    name: l.name || '',
    company: l.company && l.company !== '—' ? l.company : '',
    source: l.source || defaultSource,
    interest: l.propertyInterest || '',
    profession: l.profession || '',
    city: l.city || '',
    email: l.email || '',
    phones: (l.phones?.length ? l.phones : [l.phone || '']).map(text => ({ text, cc: DEFAULT_COUNTRY })),
  };
};

// Global use: no props, opened by modal 'add-lead' / 'edit-lead'.
// Embedded use (Project console → Create lead): `open`, `onClose`, `onCreated`
// and `interest` (the project, saved as the lead's Project Interest). It never
// touches the global modal, so the console underneath stays open, and the
// Project Interest field is hidden because the console fills it.
// addLeadFn reports why it failed; say that instead of always blaming the connection.
function addLeadFailure(res) {
  if (res?.invalid) return 'Could not save: the phone number is not valid. Check the digits and country code.';
  const status = res?.status;
  if (status === 401 || status === 403) return 'Could not save: the server refused it (' + status + '). Your session may have expired. Sign out and back in, then try again.';
  if (status === 409) return 'Could not save: this lead already exists on the server.';
  if (status >= 500) return 'Could not save: the server had an error (' + status + '). Try again in a moment.';
  if (status) {
    let msg = '';
    try { msg = JSON.parse(res.body || '{}').message || ''; } catch { /* body was not JSON */ }
    return 'Could not save (' + status + ')' + (msg ? ': ' + String(msg).slice(0, 140) : '') + '.';
  }
  return 'Could not save customer — check your connection and try again.';
}

export default function AddLeadModal({ open, onClose, onCreated, interest: fixedInterest } = {}) {
  const app = useApp();
  const { user, refreshDB, showToast } = app;
  const embedded = open !== undefined;
  const modal = embedded ? (open ? 'add-lead' : null) : app.modal;
  const panLead = embedded ? null : app.panLead;
  const closeModal = embedded ? onClose : app.closeModal;
  // Embedded: hand the lead back instead of opening its panel over the console.
  const setPanLead = embedded ? () => {} : app.setPanLead;
  const isEdit = modal === 'edit-lead';
  const isOpen = modal === 'add-lead' || isEdit;
  const uid = useId(); // field ids, so each <label htmlFor> points at its field
  // Agents get a different source list (Event / Walking / Personal / Team Lead).
  const sourceOpts = user?.role === ROLES.AGENT ? SOURCE_OPTIONS_IA : SOURCE_OPTIONS_DEFAULT;
  const defaultSource = sourceOpts[0];
  // Only Admin / Management may edit existing phone numbers. For everyone
  // else (Team Lead, Agent) phones are read-only when editing.
  // Phone is the lead's identity — it is the dedup key every import and manual add
  // matches on — so it is captured at creation and locked afterwards for every role,
  // Admin and Master included. There is no override.
  const canEditPhone = !isEdit;
  // Source is stamped when the lead is created and is never editable afterwards —
  // no role override, so reporting by source stays trustworthy.
  const canEditSource = !isEdit;

  const nameRef = useRef();
  const companyRef = useRef();
  const profRef = useRef();
  const cityRef = useRef();
  const emailRef = useRef();

  // One row per number: the text as typed and the country picked for it
  // (PhoneField). The country code is worked out on save — see resolvePhone.
  const [phones, setPhones] = useState([{ text: '', cc: DEFAULT_COUNTRY }]);
  const [interest, setInterest] = useState(''); // multi project-interest tags (comma-joined)
  // State, not a ref: the locked view renders no <select> for a ref to hang off.
  const [source, setSource] = useState(defaultSource);
  // Guards against double-submit while the cloud write is in flight (adding a lead
  // now awaits the server before confirming — see addLeadFn).
  const [saving, setSaving] = useState(false);

  const modalRef = useRef(null);
  const baselineRef = useRef('');

  // Opening resets the form in two halves: the controlled fields during render,
  // the uncontrolled inputs (and the baseline read from them) after commit.
  if (useChanged(isOpen && `${isEdit}:${panLead}:${defaultSource}`) && isOpen) {
    setSaving(false); // never reopen stuck in a saving state
    const f = initialForm(isEdit, panLead, defaultSource);
    if (f) {
      setSource(f.source);
      setInterest(f.interest);
      setPhones(f.phones);
    }
  }
  useEffect(() => {
    if (!isOpen) return;
    const f = initialForm(isEdit, panLead, defaultSource);
    if (!f) return;
    nameRef.current.value = f.name;
    companyRef.current.value = f.company;
    profRef.current.value = f.profession;
    cityRef.current.value = f.city;
    emailRef.current.value = f.email;
    baselineRef.current = formKey(f);
  }, [isOpen, isEdit, panLead, defaultSource]);

  // Text typed into the project picker but not yet added as a tag counts too.
  const isDirty = () => formKey({
    name: nameRef.current?.value || '',
    company: companyRef.current?.value || '',
    source, interest,
    profession: profRef.current?.value || '',
    city: cityRef.current?.value || '',
    email: emailRef.current?.value || '',
    phones,
    pending: modalRef.current?.querySelector('.pip-input')?.value || '',
  }) !== baselineRef.current;

  // ✕, Cancel, the backdrop and Esc close through the guard: an untouched form
  // just closes, one with input asks first (Projects → Add Property's structure).
  const guard = useDiscardGuard({
    isOpen, isDirty, onClose: closeModal, busy: saving,
    ask: isEdit
      ? { title: 'Exit without saving?', description: 'Your changes will be lost.' }
      : { title: 'Exit without saving?', description: 'This new lead will be lost.' },
  });

  const setRow = (i, patch) => setPhones(p => p.map((x, j) => j === i ? { ...x, ...patch } : x));
  const updatePhone = (i, v) => setRow(i, { text: v.replace(/[^\d+ ]/g, '') });
  // A further number starts in the primary's country: a Dubai client's second
  // number is most likely Emirati too.
  const addPhone = () => setPhones(p => [...p, { text: '', cc: phoneCountry(p[0].text, p[0].cc).iso || DEFAULT_COUNTRY }]);
  const removePhone = (i) => setPhones(p => p.filter((_, j) => j !== i));

  const submit = async () => {
    if (saving) return; // in-flight guard — no double submit
    const name = nameRef.current.value.trim();
    if (!name) { showToast('Name is required', 'err'); return; }
    // Only resolved where phones can actually be entered. On edit they are locked and
    // echoed back from the lead, so validating them would let one legacy bad number
    // block every other edit to that lead. Each number gets its country code here
    // (resolvePhone), stored as digits with the code — 8801712345678.
    let cleanPhones = [];
    if (canEditPhone) {
      const typed = phones.filter(p => p.text.trim());
      if (!typed.length) { showToast('A phone number is required', 'err'); return; }
      const nums = typed.map(p => resolvePhone(p.text, p.cc));
      const bad = nums.findIndex(n => !n);
      if (bad >= 0) { showToast(`Check the number ${typed[bad].text.trim()} — it is too short or too long`, 'err'); return; }
      cleanPhones = [...new Set(nums.map(n => n.digits))];
    }

    const phone = cleanPhones[0];
    const email = emailRef.current.value.trim();
    const company = companyRef.current.value.trim();
    const prop = embedded ? (fixedInterest || '') : interest.trim();
    const profession = profRef.current.value.trim();
    const city = cityRef.current.value.trim();

    if (isEdit && panLead) {
      // No duplicate-phone check here: phones are locked on edit, so they cannot clash
      // with another lead. Running it anyway would let a pre-existing duplicate
      // elsewhere in the DB block unrelated edits (e.g. fixing a typo in the name).
      const old = getLead(panLead);
      const changes = [];
      if (old.name !== name) changes.push(`Name: "${old.name}" → "${name}"`);
      if ((old.email || '') !== email) changes.push(`Email: ${old.email || '—'} → ${email || '—'}`);
      if ((old.company || '—') !== (company || '—')) changes.push(`Company: ${old.company || '—'} → ${company || '—'}`);
      if ((old.propertyInterest || '') !== prop) changes.push(`Property: ${old.propertyInterest || '—'} → ${prop || '—'}`);
      if ((old.profession || '') !== profession) changes.push(`Profession: ${old.profession || '—'} → ${profession || '—'}`);
      if ((old.city || '') !== city) changes.push(`Location: ${old.city || '—'} → ${city || '—'}`);
      // `phone`, `phones` and `source` are deliberately absent: all three are locked on
      // edit, so they are never written back.
      updLead(panLead, { name, email, company: company || '—', propertyInterest: prop, profession, city });
      if (changes.length > 0) addAct(panLead, { type: 'NOTE', description: 'Lead updated — ' + changes.join(', '), userId: user.id, userName: user.name, durationSeconds: 0 });
      closeModal(); refreshDB(); showToast('Lead updated', 'ok');
    } else {
      const dup = leadByPhone(phone);
      if (dup) {
        // Lead already on the server. If it belongs to another team (not the
        // current agent's team root), block — only an admin can swap it over.
        const isAdmin = user.role === ROLES.MGMT || user.role === ROLES.MASTER;
        const otherTeam = dup.teamId && user.teamId && dup.teamId !== user.teamId;
        if (!isAdmin && otherTeam) {
          showToast(`This lead (ID ${leadCode(dup)}) is already on another agent’s panel. Please contact your admin to swap.`, 'err');
          return;
        }
        // number already exists → update it, and alert which agent owns it
        const owner = dup.assignedToName || '—';
        // `phones` and `source` are deliberately absent. This branch is reached from the
        // Add form, where both fields are editable, so writing them here would be a way
        // to mutate a locked field on an existing lead just by re-submitting its number.
        // Writing `phones` was also destructive: it replaced the whole array, so a
        // re-submit carrying only the primary silently dropped the lead's secondaries.
        // Source stays put too — the channel that first produced the lead earned it.
        updLead(dup.id, { name, email, company: company || '—', propertyInterest: prop, profession, city });
        addAct(dup.id, { type: 'NOTE', description: `Re-submitted ${phone} — record updated (already handled by ${owner})`, userId: user.id, userName: user.name, durationSeconds: 0 });
        closeModal(); refreshDB();
        showToast(`Number ${phone} already exists — handled by ${owner}. Record updated.`, 'warn');
        onCreated?.({ id: dup.id, name, phone });
        setTimeout(() => setPanLead(dup.id), 150);
        return;
      }
      // Strict-block: addLeadFn writes to the cloud first and only reports ok:true
      // once it persisted (or sync is disabled). On a genuine failure we keep the
      // modal open and surface the error instead of a false "Lead added".
      setSaving(true);
      let res;
      try {
        res = await addLeadFn(name, phone, cleanPhones, email, [], company, source, prop, profession, city, user);
      } finally {
        setSaving(false);
      }
      if (!res || !res.ok) {
        console.error('Add lead failed:', res);
        showToast(addLeadFailure(res), 'err');
        return; // leave the modal open so the user can retry
      }
      closeModal(); refreshDB(); showToast('Lead added', 'ok');
      onCreated?.({ id: res.id, name, phone });
      setTimeout(() => setPanLead(res.id), 150);
    }
  };

  return (
    <div className={`mov${isOpen ? ' on' : ''}`} {...guard.backdropProps}>
      <div className="modal" ref={modalRef} {...guard.modalProps}>
        <div className="m-hd">
          <div className="m-ttl">{isEdit ? 'Edit Customer' : 'Add New Lead'}</div>
          <button className="m-x" onClick={guard.requestClose}><Mi>close</Mi></button>
        </div>
        <div className="m-body">
          <div className="fg">
            <label htmlFor={`${uid}name`}>Full Name *</label>
            <input id={`${uid}name`} className="fi" ref={nameRef} type="text" placeholder="e.g. Rahim Ahmed" />
          </div>

          {/* Phone numbers — entered at creation, read-only once the lead exists. */}
          <div className="fg">
            <label htmlFor={canEditPhone ? `${uid}phone` : undefined} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              Phone Number(s){canEditPhone ? ' *' : ''}
              {!canEditPhone && <Mi style={{ fontSize: '14px', color: 'var(--t3)' }}>lock</Mi>}
            </label>
            {canEditPhone ? (
              <>
                {phones.map((p, i) => (
                  <PhoneField key={i} id={i === 0 ? `${uid}phone` : undefined} text={p.text} country={p.cc}
                    countries={LEAD_COUNTRIES}
                    onText={v => updatePhone(i, v)} onCountry={cc => setRow(i, { cc })}
                    placeholder={i === 0 ? '01712-345678 or +971 50 123 4567' : 'Additional number'}>
                    {phones.length > 1 && (
                      <button type="button" onClick={() => removePhone(i)}
                        style={{ padding: '0 10px', borderRadius: 'var(--r-sm)', background: 'var(--red-l)', color: 'var(--red)', border: 'none', cursor: 'pointer', flexShrink: 0 }}>
                        <Mi>remove</Mi>
                      </button>
                    )}
                  </PhoneField>
                ))}
                <button type="button" onClick={addPhone}
                  style={{ marginTop: '6px', fontSize: '12px', color: 'var(--blue)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', padding: 0 }}>
                  <Mi>add</Mi> Add number
                </button>
              </>
            ) : (
              // Read-only: plain text with a lock icon, no inputs, no Add button.
              <div className="ro-field">
                {phones.filter(p => p.text).length
                  ? phones.filter(p => p.text).map((p, i) => (
                      <div key={i} className="ro-phone"><Mi className="ro-lock">lock</Mi>{p.text}</div>
                    ))
                  : <div className="ro-phone"><Mi className="ro-lock">lock</Mi>—</div>}
              </div>
            )}
          </div>

          {/* Email */}
          <div className="fg">
            <label htmlFor={`${uid}email`}>Email</label>
            <input id={`${uid}email`} className="fi" ref={emailRef} type="email" placeholder="e.g. primary@email.com" />
          </div>

          <div className="fg-row">
            <div className="fg"><label htmlFor={`${uid}company`}>Company</label><input id={`${uid}company`} className="fi" ref={companyRef} type="text" placeholder="optional" /></div>
            <div className="fg"><label htmlFor={`${uid}prof`}>Profession</label><input id={`${uid}prof`} className="fi" ref={profRef} type="text" placeholder="e.g. Business Owner" /></div>
          </div>
          <div className="fg-row">
            <div className="fg">
              <label htmlFor={canEditSource ? `${uid}source` : undefined} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                Source
                {!canEditSource && <Mi style={{ fontSize: '14px', color: 'var(--t3)' }}>lock</Mi>}
              </label>
              {canEditSource ? (
                <select id={`${uid}source`} className="fi" value={source} onChange={e => setSource(e.target.value)}>
                  {sourceOpts.map(s => <option key={s} value={s}>{SRC_LABELS[s] || s}</option>)}
                </select>
              ) : (
                // Read-only: source is stamped at creation and never changes.
                <div className="ro-value"><Mi className="ro-lock">lock</Mi>{SRC_LABELS[source] || source || '—'}</div>
              )}
            </div>
            <div className="fg"><label htmlFor={`${uid}city`}>Customer Location</label><input id={`${uid}city`} className="fi" ref={cityRef} type="text" placeholder="e.g. Dhaka, Chattogram" /></div>
          </div>
          {!embedded && <div className="fg">
            <label htmlFor={`${uid}interest`}>Project Interest <span className="fg-hint">— add one or more</span></label>
            <ProjectInterestPicker id={`${uid}interest`} value={interest} onChange={setInterest} />
          </div>}
        </div>
        <div className="m-ft">
          <button className="btn btn-g" onClick={guard.requestClose} disabled={saving}>Cancel</button>
          <button className="btn btn-p" onClick={submit} disabled={saving}>
            <Mi>{saving ? 'hourglass_empty' : 'save'}</Mi>{saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
