import useNavState from '../../hooks/useNavState.js';
import { AsAgent } from '../../context/AppContext.jsx';
import TeamLeadDash from './TeamLeadDash.jsx';
import AgentDash from './AgentDash.jsx';

// A Team Lead who also works leads personally: one account, two views of Home.
// "Team" is the usual Team Lead dashboard (team values, pipeline, performance).
// "My leads" is the Agent dashboard over only the leads assigned to them. The
// account keeps its Team Lead role, so every team page and deal value stays
// available whichever tab is open.
export default function TeamLeadHome() {
  const [tab, setTab] = useNavState('home.tltab', 'team');
  return (
    <>
      <div className="wm-switch" role="tablist" aria-label="Home view">
        <button type="button" role="tab" aria-selected={tab === 'team'} className={tab === 'team' ? 'on' : ''} onClick={() => setTab('team')}>Team</button>
        <button type="button" role="tab" aria-selected={tab === 'me'} className={tab === 'me' ? 'on' : ''} onClick={() => setTab('me')}>My leads</button>
      </div>
      {tab === 'me' ? <AsAgent><AgentDash /></AsAgent> : <TeamLeadDash />}
    </>
  );
}
