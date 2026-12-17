import { useCallback, useEffect, useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import type { Workspace } from '@utmos/shared';
import { ApiError, api } from './api';
import { Layout } from './components/Layout';
import { WorkspaceProvider, type AiStatus } from './store';
import { AuthScreen } from './screens/Auth';
import { LocalStartScreen } from './screens/LocalStart';
import { BROWSER_ONLY } from './mode';
import { TodayScreen } from './screens/Today';
import { ReviewScreen } from './screens/Review';
import { ConceptsScreen } from './screens/Concepts';
import { IntakeScreen } from './screens/Intake';
import { WorkspaceScreen } from './screens/Workspace';
import { MasteryScreen } from './screens/Mastery';
import { GraphScreen } from './screens/Graph';
import { JournalScreen } from './screens/Journal';
import { PromptsScreen } from './screens/Prompts';
import { ToolboxScreen } from './screens/Toolbox';
import { ScienceScreen } from './screens/Science';
import { RoadmapScreen } from './screens/Roadmap';
import { SettingsScreen } from './screens/Settings';

type Boot =
  | { state: 'loading' }
  | { state: 'anon' }
  | { state: 'error'; message: string }
  | { state: 'ready'; email: string; workspace: Workspace; ai: AiStatus };

export function App() {
  const [boot, setBoot] = useState<Boot>({ state: 'loading' });

  const load = useCallback(async () => {
    try {
      const me = await api.get<{ user: { email: string } }>('/auth/me');
      const w = await api.get<{ workspace: Workspace; ai: AiStatus }>('/workspace');
      setBoot({ state: 'ready', email: me.user.email, workspace: w.workspace, ai: w.ai });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setBoot({ state: 'anon' });
      else setBoot({ state: 'error', message: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (boot.state === 'loading')
    return (
      <div className="auth-wrap">
        <p className="muted">Opening your notebook…</p>
      </div>
    );
  if (boot.state === 'anon') return BROWSER_ONLY ? <LocalStartScreen onDone={load} /> : <AuthScreen onDone={load} />;
  if (boot.state === 'error')
    return (
      <div className="auth-wrap">
        <div className="auth stack">
          <h1>{BROWSER_ONLY ? 'UTMOS can’t open its storage in this browser' : 'UTMOS can’t reach its server'}</h1>
          <p className="muted">{boot.message}</p>
          <button type="button" className="btn primary" onClick={load}>
            Try again
          </button>
        </div>
      </div>
    );

  return (
    <WorkspaceProvider initial={boot.workspace} ai={boot.ai}>
      <Layout email={boot.email}>
        <Routes>
          <Route path="/" element={<TodayScreen />} />
          <Route path="/review" element={<ReviewScreen />} />
          <Route path="/concepts" element={<ConceptsScreen />} />
          <Route path="/concepts/new" element={<IntakeScreen />} />
          <Route path="/concepts/:id" element={<WorkspaceScreen />} />
          <Route path="/mastery" element={<MasteryScreen />} />
          <Route path="/graph" element={<GraphScreen />} />
          <Route path="/journal" element={<JournalScreen />} />
          <Route path="/prompts" element={<PromptsScreen />} />
          <Route path="/toolbox" element={<ToolboxScreen />} />
          <Route path="/science" element={<ScienceScreen />} />
          <Route path="/roadmap" element={<RoadmapScreen />} />
          <Route path="/settings" element={<SettingsScreen />} />
          <Route
            path="*"
            element={
              <div className="page">
                <h1>Page not found</h1>
                <p className="muted">
                  <Link to="/">Go to Today</Link>
                </p>
              </div>
            }
          />
        </Routes>
      </Layout>
    </WorkspaceProvider>
  );
}
