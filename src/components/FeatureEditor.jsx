import { useState } from "react";
import { FEATURE_KEYS, DATA_KEYS, FEATURE_LABELS, FEATURE_HINTS, HIDDEN_VIEWS } from '../lib/constants.js';
import './FeatureEditor.css';

// The one feature-access editor, used by EditAgentModal and the Access Management tab: a switch per
// feature, in groups. `value` is the set being edited (initialFeatures in constants.js seeds it); the
// caller saves it through accessAdmin.setFeatures, so the server applies the same rules
// (access-rules.js). The long explanations are the switches' tooltips, not text on the page.

const PAGE_KEYS = FEATURE_KEYS.filter(k => !DATA_KEYS.includes(k) && !HIDDEN_VIEWS.has(k));
const GROUPS = [
  ['Sales', ['dashboard', 'leads', 'add_customer', 'conversations', 'meta_chat', 'calendar', 'meeting', 'pipeline']],
  ['Projects', ['properties', 'booking', 'requests', 'inventory', 'publicproject']],
  ['Reports', ['reports', 'agentperf', 'perfreports', 'fbleads', 'metacapi']],
  ['Admin', ['team', 'accounts', 'relay', 'finance_approve', 'self_forward']],
];
const grouped = new Set(GROUPS.flatMap(([, ks]) => ks));
const ALL_GROUPS = [
  ['Booking data', DATA_KEYS],
  ...GROUPS.map(([n, ks]) => [n, ks.filter(k => PAGE_KEYS.includes(k))]),
  ['More', PAGE_KEYS.filter(k => !grouped.has(k))],
].filter(([, ks]) => ks.length);

export default function FeatureEditor({ value, onToggle, disabled = false }) {
  const [tab, setTab] = useState(ALL_GROUPS[0][0]);
  const [name, keys] = ALL_GROUPS.find(g => g[0] === tab) || ALL_GROUPS[0];
  const on = keys.filter(k => value.has(k)).length;
  const allOn = on === keys.length;
  return (
    <div className="fx">
      <div className="rg-tabs" role="tablist">
        {ALL_GROUPS.map(([n, ks]) => (
          <button key={n} type="button" role="tab" aria-selected={n === name} className={`rg-tab${n === name ? " on" : ""}`} onClick={() => setTab(n)}>
            {n} <i>{ks.filter(k => value.has(k)).length}/{ks.length}</i>
          </button>
        ))}
      </div>
      {!disabled && (
        <div className="rg-sub">
          <span className="bk-cap">{name}</span>
          <button type="button" className="rg-all" onClick={() => keys.forEach(k => { if (value.has(k) === allOn) onToggle(k); })}>{allOn ? "Clear" : "Select all"}</button>
        </div>
      )}
      <div className="rg-list">
        {keys.map(k => (
          <label key={k} className={`fx-row${value.has(k) ? " on" : ""}${disabled ? " off" : ""}`} title={FEATURE_HINTS[k] || undefined}>
            <span>{FEATURE_LABELS[k] || k}</span>
            <input type="checkbox" role="switch" className="fx-sw" checked={value.has(k)} disabled={disabled} onChange={() => onToggle(k)} />
          </label>
        ))}
      </div>
    </div>
  );
}
