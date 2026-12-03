import { useState } from 'react';
import Mi from '../Mi.jsx';
import AdSourceCard from './AdSourceCard.jsx';
import ChatSendPanel from './ChatSendPanel.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { addLeadFn } from '../../lib/db.js';
import { waLinkLead } from '../../lib/wa.js';
import { projectForLead } from '../../lib/projectSend.js';
import { avc, ini, fmtBDT, leadDisplayStatus, srclabel } from '../../lib/helpers.js';

// Right rail of Conversations: who this client is in the CRM, what they want, where they came
// from, and the project files to send them. Links the thread to an existing lead when the phone
// matches and offers to create one when it doesn't.
export default function ChatLeadPane({ conv, lead, onLinked, onSend, sendDisabled, onOpenLead }) {
  const { user, setPanLead, showToast } = useApp();
  const [creating, setCreating] = useState(false);

  if (!conv) return null;

  const createLead = async () => {
    setCreating(true);
    try {
      // Ads are the only automatic non-manual source we can attribute here.
      const source = conv.source === 'AD' ? 'WHATSAPP_ADS' : 'PERSONAL';
      const id = addLeadFn(
        conv.name || conv.phone, conv.phone, null, '', null, '—',
        source, conv.adMeta?.title || '', 0, '', '', user
      );
      if (!id) { showToast('Could not create a lead — invalid phone number.', 'err'); return; }
      await waLinkLead(conv.id, id);
      onLinked?.(id);
      showToast('Lead created and linked.', 'ok');
    } finally {
      setCreating(false);
    }
  };

  const ds = lead ? leadDisplayStatus(lead) : null;
  const project = lead ? projectForLead(lead) : null;
  const wants = project?.name || lead?.propertyInterest || '';

  return (
    <aside className="wa-pane cvp">
      <section className="cvp-card cvp-who">
        {conv.avatarUrl
          ? <img className="cvp-av" src={conv.avatarUrl} alt="" />
          : <span className="cvp-av" style={{ '--av': avc(conv.name || conv.phone) }}>{ini(conv.name || conv.phone)}</span>}
        <div className="cvp-who-t">
          <b>{lead?.name || conv.name || conv.phone}</b>
          <a href={`tel:${conv.phone}`}>{conv.phone}</a>
        </div>
        {ds && <span className={`bdg ${ds.cls}`}>{ds.label}</span>}
        {lead ? (
          <button type="button" className="cvp-link" onClick={() => { onOpenLead?.(); setPanLead(lead.id); }}><Mi>open_in_new</Mi>Open lead{lead.assignedToName ? ` · ${lead.assignedToName}` : ''}</button>
        ) : (
          <button type="button" className="cvp-link" disabled={creating} onClick={createLead}><Mi>person_add</Mi>{creating ? 'Creating…' : 'No lead for this number. Create one'}</button>
        )}
      </section>

      {lead && (
        <section className="cvp-card">
          <span className="cvp-cap">Wants</span>
          <b>{wants || 'No project tagged'}</b>
          <p className="cvp-mu">{[lead.budget > 0 ? fmtBDT(lead.budget) : '', lead.city].filter(Boolean).join(' · ') || 'Budget not recorded'}</p>
          <span className="cvp-cap">Came from</span>
          <b>{srclabel(lead.source)}</b>
          {conv.adMeta?.title && <p className="cvp-mu">“{conv.adMeta.title}”</p>}
        </section>
      )}

      {!lead && <AdSourceCard conv={conv} />}

      <ChatSendPanel project={project} disabled={sendDisabled} onSend={onSend} />
    </aside>
  );
}
