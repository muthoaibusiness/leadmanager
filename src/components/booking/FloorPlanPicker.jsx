import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Mi from './Ic.jsx';
import { readBrochure } from '../../lib/shopDocs.js';

// Some brochures are pictures only: no page carries the words "floor plan", so the
// pages cannot be found by reading them. This shows every page as a thumbnail and
// the manager ticks the floor plans; the pages ticked become the Floor plans document.
// `source`: the brochure link / file URL, or the PDF File itself.
export default function FloorPlanPicker({ source, project, kind = 'plans', onBuild, onClose }) {
  const map = kind === 'map'; // one page: the location map picture
  const [state, setState] = useState({ blob: null, n: 0, error: '' });
  const [picked, setPicked] = useState(() => new Set());
  const grid = useRef(null);

  useEffect(() => {
    let dead = false;
    let pdf = null;
    (async () => {
      try {
        const blob = typeof source === 'string' ? await readBrochure(source) : source;
        const { openPdf, renderPdfPage } = await import('../../lib/floorPlan.js');
        pdf = await openPdf(blob);
        if (dead) return;
        setState({ blob, n: pdf.numPages, error: '' });
        // Thumbnails one by one, so the first pages show at once.
        for (let p = 1; p <= pdf.numPages && !dead; p++) {
          const c = await renderPdfPage(pdf.doc, p, 360);
          const slot = grid.current?.querySelector(`[data-page="${p}"]`);
          if (slot && !dead) { c.className = 'bkd-pk-img'; slot.replaceChildren(c); } else { c.width = c.height = 0; }
        }
      } catch (e) {
        if (!dead) setState({ blob: null, n: 0, error: e.message || String(e) });
      }
    })();
    return () => { dead = true; pdf?.destroy(); };
  }, [source]);

  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);

  const toggle = (p) => setPicked((s) => { if (map) return s.has(p) ? new Set() : new Set([p]); const x = new Set(s); if (x.has(p)) x.delete(p); else x.add(p); return x; });

  return createPortal(
    <div className="bk bkd-scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bkd-modal bkd-pk" role="dialog" aria-label={`Choose the ${map ? 'map page' : 'floor plans'} of ${project.name}`}>
        <div className="bkd-modal-h">
          <h3>{map ? 'Choose the map page' : 'Choose the floor plans'} · {project.name}</h3>
          <button type="button" className="bk-close" aria-label="Close" onClick={onClose}><Mi>close</Mi></button>
        </div>
        <div className="bkd-modal-b">
          <p className="bk-cap" style={{ margin: '0 0 10px' }}>{map ? 'No page of this brochure says "map" in text, so tick the page that shows the location map. It becomes the project\'s Address & map picture.' : 'No page of this brochure says "floor plan" in text, so tick the floor-plan pages yourself. They become the project\'s Floor plans document.'}</p>
          {state.error ? <div className="bk-hint">{state.error}</div> : !state.n ? <div className="bk-hint">Reading the brochure…</div> : null}
          <div className="bkd-pk-grid" ref={grid}>
            {Array.from({ length: state.n }, (_, i) => i + 1).map((p) => (
              <button key={p} type="button" className={`bkd-pk-it${picked.has(p) ? ' on' : ''}`} aria-pressed={picked.has(p)} onClick={() => toggle(p)}>
                <span className="bkd-pk-th" data-page={p} />
                <span className="bkd-pk-no">{picked.has(p) && <Mi>check_circle</Mi>}Page {p}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="bkd-modal-f">
          <button type="button" className="bk-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="bk-btn primary" disabled={!picked.size || !state.blob} onClick={() => onBuild(state.blob, [...picked])}>
            {map ? 'Use this page as the map' : `Create floor plans (${picked.size} ${picked.size === 1 ? 'page' : 'pages'})`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
