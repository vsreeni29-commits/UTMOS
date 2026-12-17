import { Link } from 'react-router-dom';
import { HUMAN_ONLY, ROADMAP } from '@utmos/shared';

export function RoadmapScreen() {
  const built = ROADMAP.filter((r) => r.status === 'built');
  const deferred = ROADMAP.filter((r) => r.status === 'deferred');
  return (
    <div className="page stack-lg">
      <div className="page-head">
        <div>
          <h1>Automation & roadmap</h1>
          <p>What UTMOS automates today, what is deferred, and what will always be yours to do.</p>
        </div>
      </div>
      <div className="callout info">
        <h4>Always done by you</h4>
        <p className="measure">{HUMAN_ONLY}</p>
      </div>
      <section className="stack" aria-labelledby="b-h">
        <h2 id="b-h">Built</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Integration</th>
                <th>What it does</th>
              </tr>
            </thead>
            <tbody>
              {built.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.name}</strong>
                  </td>
                  <td className="small">{r.automatable}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">
          Downloads and the webhook address are in <Link to="/settings">Settings</Link>.
        </p>
      </section>
      <section className="stack" aria-labelledby="d-h">
        <h2 id="d-h">Deferred</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>What you can do now</th>
                <th>What it would take</th>
              </tr>
            </thead>
            <tbody>
              {deferred.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.name}</strong>
                  </td>
                  <td className="small">{r.automatable}</td>
                  <td className="small muted">{r.customDev}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
