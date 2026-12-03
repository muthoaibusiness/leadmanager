import { useEffect, useMemo, useState } from 'react';
import Mi from '../Mi.jsx';
import { SEND_KINDS, sendSetFor, sendTypeOf, loadWaProjects, matchWaProject } from '../../lib/projectSend.js';

// Conversations › Send: the six kinds of project file, for the project tagged on the lead.
// A kind with one file sends it on click; a kind with several opens its list, where each file
// (or all of them) can be sent. Files come from lib/projectSend.js.
export default function ChatSendPanel({ project, disabled, onSend }) {
  const [bot, setBot] = useState(null);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let live = true;
    loadWaProjects().then(rows => { if (live) setBot(rows); });
    return () => { live = false; };
  }, []);

  const files = useMemo(() => (project ? sendSetFor(project, matchWaProject(project, bot || [])) : null), [project, bot]);

  const send = async (kind, list) => {
    if (disabled || busy) return;
    setBusy(kind.key);
    try {
      for (const item of list) {
        const { type, mime } = sendTypeOf(item, kind.key);
        let name = item.name || kind.label;
        if (type === 'document' && !/\.[a-z0-9]{2,4}$/i.test(name)) name += mime === 'application/pdf' ? '.pdf' : '';
        await onSend({ type, body: '', mediaUrl: item.url, mediaMime: mime, mediaName: name });
      }
      setOpen(null);
    } finally { setBusy(''); }
  };

  return (
    <section className="cvp-card cvp-send" aria-label="Send to client">
      <h4>Send</h4>
      {!project ? (
        <p className="cvp-mu">Tag a project on this lead to send its brochure, plans and updates.</p>
      ) : (
        <div className="cvp-send-list">
          {SEND_KINDS.map(k => {
            const list = files?.[k.key] || [];
            const many = list.length > 1;
            const isOpen = open === k.key;
            return (
              <div key={k.key} className={`cvp-send-k${isOpen ? ' open' : ''}`}>
                <button type="button" className="cvp-send-b" disabled={disabled || !list.length || !!busy}
                  title={!list.length ? `No ${k.label.toLowerCase()} added for ${project.name}` : many ? `${list.length} files` : `Send ${list[0].name || k.label}`}
                  onClick={() => (many ? setOpen(isOpen ? null : k.key) : send(k, list))}>
                  <Mi>{k.icon}</Mi><span className="cvp-send-l">{k.label}</span>
                  {busy === k.key ? <i className="wa-spin" /> : !list.length ? <em>Not added</em> : many ? <em>{list.length}<Mi>{isOpen ? 'expand_less' : 'expand_more'}</Mi></em> : null}
                </button>
                {isOpen && (
                  <ul className="cvp-send-files">
                    {list.map((x, i) => (
                      <li key={x.url + i}>
                        <span title={x.url}>{x.name || `${k.label} ${i + 1}`}</span>
                        <button type="button" disabled={disabled || !!busy} onClick={() => send(k, [x])} aria-label={`Send ${x.name || k.label}`}><Mi>send</Mi></button>
                      </li>
                    ))}
                    <li><button type="button" className="cvp-send-all" disabled={disabled || !!busy} onClick={() => send(k, list)}>Send all {list.length}</button></li>
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
