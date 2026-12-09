import { useState } from 'react';
import { backfillFloorPlans, libOf } from '../../lib/shopDocs.js';
import Mi from './Ic.jsx';
import { projectCover, saveProject } from '../../lib/projects.js';
import { bookingPlans } from '../../lib/floorText.js';
import { getProperty } from '../../lib/db.js';
import { canSee, effectiveRole, ROLES } from '../../lib/constants.js';
import { useApp } from '../../context/AppContext.jsx';
import useProjectNav from '../../hooks/useProjectNav.js';

// Booking, step one: every project as a card. A project opens on its floors
// (and then its shops); one with no floors to book yet (no floor plan, and not a
// residential tower whose unit names carry their floor) cannot be booked from here
// and says so. Whoever manages projects can also add one here, edit its details, or
// open its floor plans and units.
export default function ProjectList({ projects, onPick }) {
  const { user, setPropEdit, openModal, showToast } = useApp();
  const pnav = useProjectNav();
  // An agent books from here but never edits or adds projects, whatever features were granted.
  const manage = canSee(user, 'properties') && effectiveRole(user) !== ROLES.AGENT;
  const edit = (id) => { const p = getProperty(id); if (p) { setPropEdit(p); openModal('property-edit'); } };
  const [q, setQ] = useState('');
  // Management: cut a floor-plans document out of every project's uploaded brochure that has none yet.
  const [plansBusy, setPlansBusy] = useState('');
  const canPlans = user?.role === 'MANAGEMENT' || user?.role === 'MASTER';
  const buildAllPlans = async () => {
    if (plansBusy) return;
    setPlansBusy('Starting…');
    try {
      const r = await backfillFloorPlans(libOf(user.companyId), projects, user, setPlansBusy, saveProject);
      const parts = [];
      if (r.made.length) parts.push(`${r.made.length} created (${r.made.join(', ')})`);
      if (r.addresses.length) parts.push(`address added from the brochure (${r.addresses.join(', ')})`);
      if (r.skipped) parts.push(`${r.skipped} already had one`);
      if (r.none.length) parts.push(`no floor-plan text (open its Documents › Floor plans › Create from the brochure and tick the pages): ${r.none.join(', ')}`);
      if (r.failed.length) parts.push(`failed: ${r.failed.map(f => `${f.name} (${f.error})`).join('; ')}`);
      showToast(parts.length ? `Floor plans from brochures: ${parts.join(' · ')}` : 'No project has a brochure file waiting for floor plans.', r.failed.length ? 'err' : 'ok');
    } catch (e) {
      showToast(`Floor plans not built: ${e.message || e}`, 'err');
    } finally { setPlansBusy(''); }
  };
  const term = q.trim().toLowerCase();
  const shown = projects.filter(p => !term || `${p.name || ''} ${p.address || ''}`.toLowerCase().includes(term));

  return (
    <div className="bk">
      <div className="bkp">
        <header className="bkp-head">
          <div>
            <h2>{projects.length} {projects.length === 1 ? 'Project' : 'Projects'}</h2>
          </div>
          <div className="bkp-tools">
          {projects.length > 6 && (
            <label className="bk-search bkp-search">
              <Mi>search</Mi>
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search projects" aria-label="Search projects" />
            </label>
          )}
          {canPlans && <button type="button" className="bk-btn" disabled={!!plansBusy} onClick={buildAllPlans} title="Cut the floor plans out of every brochure that has no floor-plans file yet, and fill in missing addresses from the brochures"><Mi>description</Mi>{plansBusy || 'Floor plans from brochures'}</button>}
          {manage && <button type="button" className="bk-btn primary bkp-add" onClick={pnav.addProperty}><Mi>add</Mi>Add project</button>}
          </div>
        </header>

        {!projects.length ? (
          <div className="bk-empty bk-empty-lg"><Mi>apartment</Mi><b>No projects yet</b><span>{manage ? 'Use Add project to create one.' : 'Ask a manager to add one.'}</span></div>
        ) : !shown.length ? (
          <div className="bk-empty bk-empty-lg"><Mi>search_off</Mi><b>No project matches</b><span>Try another word.</span></div>
        ) : (
          <div className="bkp-grid">
            {shown.map(p => {
              const cover = projectCover(p);
              const ready = bookingPlans(p).length > 0; // drawn floor plans, or a residential tower's floors
              return (
                <div key={p.id} className="bkp-item">
                <button type="button" className="bkp-card" disabled={!ready} onClick={() => onPick(p.id)}
                  aria-label={ready ? `Open ${p.name}` : `${p.name}, no floor plan yet`}>
                  <span className="bkp-cover">
                    {cover ? <img src={cover} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} /> : null}
                    <Mi>apartment</Mi>
                  </span>
                  <span className="bkp-body">
                    <b>{p.name}</b>
                    <span className="bkp-addr">{p.address || 'No address yet'}</span>
                    {!ready && <span className="bkp-foot">{manage ? 'No floor plan yet. Use Plans & units to add one.' : 'No floor plan yet.'}</span>}
                  </span>
                </button>
                {manage && (
                  <span className="bkp-act">
                    <button type="button" onClick={() => edit(p.id)} aria-label={`Edit ${p.name}`} title="Edit details"><Mi>edit</Mi></button>
                  </span>
                )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
