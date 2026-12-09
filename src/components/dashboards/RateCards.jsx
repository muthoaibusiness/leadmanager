import './RateCards.css';

// One rate as a card: a round progress bar (a ring) that fills to the
// percentage, with the percentage in its middle, and what it is made of
// ("72 of 116") beside it. A rate that is still being counted (`pct` null)
// shows an empty ring and a dash.
export function RateCard({ title, hint, pct, n, d, tone, onClick }) {
  const ready = pct != null && d != null;
  const R = 54, C = 2 * Math.PI * R;
  const p = ready ? Math.max(0, Math.min(100, pct)) : 0;
  const clickable = typeof onClick === 'function';
  return (
    <div
      className={`rc rc-${tone || 'accent'}${clickable ? ' rc-click' : ''}`}
      onClick={onClick}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
    >
      <div className="rc-ring" role="img" aria-label={ready ? `${title} ${p}%` : title}>
        <svg viewBox="0 0 140 140" aria-hidden="true">
          <circle className="rc-track" cx="70" cy="70" r={R} />
          <circle
            className="rc-arc" cx="70" cy="70" r={R}
            strokeDasharray={C}
            strokeDashoffset={C * (1 - p / 100)}
            transform="rotate(-90 70 70)"
          />
        </svg>
        <b className="rc-pct">{ready ? p : '—'}{ready && <i>%</i>}</b>
      </div>
      <div className="rc-body">
        <div className="rc-ttl">{title}</div>
        <div className="rc-cnt">
          <b>{ready ? (n ?? 0) : '—'}</b>
          <span>of</span>
          <b>{ready ? d : '—'}</b>
        </div>
        {hint && <div className="rc-hint">{hint}</div>}
      </div>
    </div>
  );
}

// The two headline rates side by side.
export default function RateCards({ items }) {
  return <div className="rc-row">{items.map((it) => <RateCard key={it.title} {...it} />)}</div>;
}
