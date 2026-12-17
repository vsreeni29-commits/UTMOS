import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { dueTasks, todaysQueue } from '@utmos/shared';
import { api } from '../api';
import { BROWSER_ONLY } from '../mode';
import { useStore } from '../store';
import { Icon } from './ui';

interface NavItem {
  to: string;
  label: string;
  count?: number;
  end?: boolean;
}

export function Layout({ email, children }: { email: string; children: ReactNode }) {
  const { ws, now } = useStore();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname, loc.search]);

  const tz = ws.settings.timezone || 'UTC';
  // Same count the Today plan and the Review queue use (daily limits, recovery cap after a break).
  const due = useMemo(() => todaysQueue(ws, now).length, [ws, now]);
  const tasks = useMemo(() => dueTasks(ws.tasks, now, tz).length, [ws.tasks, now, tz]);
  const active = ws.concepts.filter((c) => c.status === 'active').length;

  const groups: { name: string; items: NavItem[] }[] = [
    {
      name: 'Study',
      items: [
        { to: '/', label: 'Today', end: true, count: tasks || undefined },
        { to: '/review', label: 'Review', count: due },
        { to: '/concepts', label: 'Concepts', count: active },
        { to: '/mastery', label: 'Mastery & evidence' },
        { to: '/graph', label: 'Graph & dashboard' },
        { to: '/journal', label: 'Journal' },
      ],
    },
    {
      name: 'Reference',
      items: [
        { to: '/prompts', label: 'Prompt library' },
        { to: '/toolbox', label: 'Toolbox' },
        { to: '/science', label: 'Science handbook' },
        { to: '/roadmap', label: 'Automation & roadmap' },
      ],
    },
    { name: 'You', items: [{ to: '/settings', label: 'Settings' }] },
  ];

  const offset = ws.settings.clockOffsetDays;
  const logout = async () => {
    await api.post('/auth/logout').catch(() => undefined);
    location.href = '/';
  };

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <nav className={open ? 'rail open' : 'rail'} aria-label="Main">
        <NavLink to="/" className="brand" end>
          <Mark />
          <span>
            UTMOS
            <small>Technical mastery notebook</small>
          </span>
        </NavLink>
        {groups.map((g) => (
          <div key={g.name}>
            <div className="rail-group">{g.name}</div>
            {g.items.map((it) => (
              <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => (isActive ? 'navlink active' : 'navlink')}>
                <span>{it.label}</span>
                {it.count != null && it.count > 0 && <span className="count">{it.count}</span>}
              </NavLink>
            ))}
          </div>
        ))}
        <div className="rail-foot">
          {offset !== 0 && (
            <div style={{ marginBottom: 8 }}>
              <span className="sim-clock" title="Simulated clock (Settings)">
                Clock {offset > 0 ? '+' : ''}
                {offset} d
              </span>
            </div>
          )}
          {BROWSER_ONLY ? (
            <div className="tiny muted">Saved in this browser only</div>
          ) : (
            <>
              <div className="tiny" style={{ overflowWrap: 'anywhere' }}>
                {email}
              </div>
              <button type="button" className="btn quiet small" onClick={logout}>
                Sign out
              </button>
            </>
          )}
        </div>
      </nav>
      <main id="main" className="main" tabIndex={-1}>
        {offset !== 0 && (
          <div className="sim-clock" style={{ marginBottom: 12 }} role="note">
            Simulated clock: {offset > 0 ? '+' : ''}
            {offset} days ({now.toLocaleDateString()})
          </div>
        )}
        {children}
      </main>
      <nav className="tabbar" aria-label="Quick">
        <NavLink to="/" end>
          <Icon name="today" />
          Today
        </NavLink>
        <NavLink to="/review">
          <Icon name="review" />
          Review{due > 0 ? ` ${due}` : ''}
        </NavLink>
        <NavLink to="/concepts">
          <Icon name="concepts" />
          Concepts
        </NavLink>
        <NavLink to="/graph">
          <Icon name="graph" />
          Graph
        </NavLink>
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Icon name="more" />
          More
        </button>
      </nav>
    </div>
  );
}

/** Small mark: a grid square with a rising level step — the notebook's own sign. */
function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
      <rect x="1" y="1" width="24" height="24" rx="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6 19h4v-4h4v-4h4V7" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
