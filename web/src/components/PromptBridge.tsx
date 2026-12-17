/**
 * Prompt Bridge: fill a template from the concept, copy it to any AI tool (or run it here when the
 * server has AI configured), paste the result back, validate it against its schema, and verify it
 * before it is used. Locked stages (AI-free) cannot be bridged at all.
 */
import { useMemo, useState } from 'react';
import {
  LEVELS,
  aiPolicy,
  fillTemplate,
  validateOutput,
  type Concept,
  type PromptTemplate,
  type StageId,
  type VerificationState,
  type Workspace,
} from '@utmos/shared';
import { api } from '../api';
import { useAction, useStore } from '../store';
import { CopyButton, ErrorBox } from './ui';

export const EMPTY_VERIFICATION: VerificationState = { checkedDocs: false, reproduced: false, crossChecked: false, versionNoted: '' };

export function promptVars(ws: Workspace, concept: Concept | null): Record<string, string> {
  if (!concept) {
    return {
      concepts: ws.concepts.map((c) => `${c.name} (L${c.effectiveLevel})`).join(', '),
      knownConcepts: ws.concepts.filter((c) => c.effectiveLevel >= 2).map((c) => c.name).join(', '),
    };
  }
  const byId = new Map(ws.concepts.map((c) => [c.id, c]));
  return {
    concept: concept.name,
    level: `${concept.effectiveLevel} (${LEVELS[concept.effectiveLevel].name})`,
    targetLevel: `${concept.targetLevel} (${LEVELS[concept.targetLevel].name})`,
    prereqs: concept.prereqIds.map((id) => byId.get(id)?.name).filter(Boolean).join(', ') || 'none recorded',
    knownConcepts: ws.concepts.filter((c) => c.effectiveLevel >= 2 && c.id !== concept.id).map((c) => c.name).join(', ') || 'none yet',
    weakPrereqs: concept.diagnostic?.weakPrereqs.join(', ') || 'none flagged',
    intendedUse: concept.intendedUse,
    domain: concept.domain,
    misconceptions: concept.misconceptions.join('; ') || 'none recorded',
    objective: concept.objective,
    concepts: ws.concepts.map((c) => c.name).join(', '),
    learnerInput: '',
  };
}

const VERSIONISH = /\b(v?\d+\.\d+(\.\d+)?|(19|20)\d{2}|version|deprecated|latest|as of)\b/i;

export function VerifyChecklist({ value, onChange, text }: { value: VerificationState; onChange: (v: VerificationState) => void; text?: string }) {
  const flagged = text ? VERSIONISH.test(text) : false;
  return (
    <fieldset className="sheet tight" style={{ border: '1px solid var(--rule)' }}>
      <legend className="small" style={{ fontWeight: 600, padding: '0 4px' }}>
        Verify before you rely on it
      </legend>
      {flagged && (
        <p className="callout warn small" style={{ marginBottom: 8 }}>
          This output mentions versions or dates. Facts like these go out of date: check them against current documentation and note what you checked.
        </p>
      )}
      <label className="check">
        <input type="checkbox" checked={value.checkedDocs} onChange={(e) => onChange({ ...value, checkedDocs: e.target.checked })} />
        <span>Checked against official docs or the spec</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={value.reproduced} onChange={(e) => onChange({ ...value, reproduced: e.target.checked })} />
        <span>Reproduced it myself (ran the code or the experiment)</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={value.crossChecked} onChange={(e) => onChange({ ...value, crossChecked: e.target.checked })} />
        <span>Cross-checked with a second, independent source</span>
      </label>
      <label className="field" style={{ marginTop: 6 }}>
        <span>Version and date checked</span>
        <input type="text" value={value.versionNoted} placeholder="e.g. .NET 9, docs read 2026-12-16" onChange={(e) => onChange({ ...value, versionNoted: e.target.value })} />
      </label>
    </fieldset>
  );
}

export function verificationScore(v?: VerificationState | null): number {
  if (!v) return 0;
  return [v.checkedDocs, v.reproduced, v.crossChecked, Boolean(v.versionNoted.trim())].filter(Boolean).length;
}

interface Props {
  template: PromptTemplate;
  concept: Concept | null;
  stage?: StageId | null;
  /** Import a validated result (schema prompts) or save it (free-text prompts). */
  onImport?: (raw: string, verification: VerificationState) => Promise<void>;
  importLabel?: string;
  compact?: boolean;
}

export function PromptBridge({ template, concept, stage, onImport, importLabel, compact }: Props) {
  const { ws, ai } = useStore();
  const st = stage ?? template.stage;
  const policy = st == null ? null : aiPolicy(st, ws.settings, ws.orchestration.find((o) => o.stage === st));
  const locked = Boolean(policy?.locked);
  const defaults = useMemo(() => promptVars(ws, concept), [ws, concept]);
  const [vars, setVars] = useState<Record<string, string>>({});
  const merged = { ...defaults, ...vars };
  const filled = fillTemplate(template.template, merged);
  const [result, setResult] = useState('');
  const [verification, setVerification] = useState<VerificationState>(EMPTY_VERIFICATION);
  const [ranWith, setRanWith] = useState<string | null>(null);
  const runAct = useAction();
  const importAct = useAction();
  const [imported, setImported] = useState(false);

  const validation = template.outputSchema && result.trim() ? validateOutput(template.outputSchema, result) : null;
  const editable = template.inputs.filter((k) => k !== 'concept');

  const runHere = () =>
    runAct.run(async () => {
      const r = await api.post<{ text: string; model: string; fellBack: boolean }>('/ai/run', { promptId: template.id, vars: merged, stage: st });
      setResult(r.text);
      setRanWith(r.fellBack ? `${r.model} (fallback)` : r.model);
      setImported(false);
    });

  const doImport = () =>
    importAct.run(async () => {
      await onImport!(result, verification);
      setImported(true);
    });

  return (
    <div className="stack">
      {!compact && (
        <div className="row between">
          <div>
            <h3>{template.name}</h3>
            <p className="muted small measure">{template.purpose}</p>
          </div>
          {policy && <span className={policy.locked ? 'chip warn' : 'chip'}>{policy.label}</span>}
        </div>
      )}
      <dl className="small" style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '2px 12px', margin: 0 }}>
        <dt className="muted">Tool</dt>
        <dd style={{ margin: 0 }}>{template.recommendedTool}</dd>
        <dt className="muted">AI role</dt>
        <dd style={{ margin: 0 }}>{template.aiRole}</dd>
        <dt className="muted">Expected output</dt>
        <dd style={{ margin: 0 }}>{template.expectedOutput}</dd>
      </dl>

      {locked ? (
        <div className="callout warn">
          <span className="lock">AI-free stage</span>
          <p className="small">{policy?.explanation} Change AI strictness in Settings if you are deliberately exploring.</p>
        </div>
      ) : (
        <>
          {editable.length > 0 && (
            <details>
              <summary className="small">Inputs ({editable.length})</summary>
              <div className="cols-2">
                {editable.map((k) => (
                  <label key={k} className="field">
                    <span className="mono">{`{{${k}}}`}</span>
                    {k === 'learnerInput' ? (
                      <textarea value={merged[k] ?? ''} onChange={(e) => setVars({ ...vars, [k]: e.target.value })} placeholder="Your explanation, code or answer" />
                    ) : (
                      <input type="text" value={merged[k] ?? ''} onChange={(e) => setVars({ ...vars, [k]: e.target.value })} />
                    )}
                  </label>
                ))}
              </div>
            </details>
          )}
          <details open={!compact}>
            <summary className="small">Prompt preview</summary>
            <pre style={{ maxHeight: 260 }}>{filled}</pre>
          </details>
          <div className="row">
            <CopyButton text={filled} label="Copy prompt" className="btn primary small" />
            {ai.enabled ? (
              <button type="button" className="btn small" onClick={runHere} disabled={runAct.pending}>
                {runAct.pending ? 'Running…' : 'Run here'}
              </button>
            ) : (
              <span className="tiny muted" title={ai.reason}>
                Run here is off on this server. Paste the result from your own tool.
              </span>
            )}
          </div>
          <ErrorBox error={runAct.error} />
          <label className="field">
            <span>Paste the result{template.outputSchema ? ' (JSON)' : ''}</span>
            <textarea className="code" rows={compact ? 5 : 8} value={result} onChange={(e) => { setResult(e.target.value); setImported(false); setRanWith(null); }} placeholder={template.outputSchema ? '{ … }' : 'Paste the AI output here'} />
            {ranWith && <span className="hint">Generated here with {ranWith}.</span>}
          </label>
          {validation && !validation.ok && (
            <div className="errorbox" role="alert">
              <strong>Doesn’t match the {template.outputSchema} schema yet</strong>
              <ul>
                {validation.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}
          {validation?.ok && (
            <div className="callout good small">
              Valid {template.outputSchema} output.
              {validation.warnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}
          {result.trim() && <VerifyChecklist value={verification} onChange={setVerification} text={result} />}
          {onImport && result.trim() && (
            <div className="row">
              <button type="button" className="btn primary" disabled={importAct.pending || (validation != null && !validation.ok)} onClick={doImport}>
                {importLabel ?? 'Import'}
              </button>
              {imported && <span className="chip good">Imported</span>}
            </div>
          )}
          <ErrorBox error={importAct.error} />
          <p className="tiny muted">
            Verify by: {template.verifyBy} Next: {template.nextActivity}
          </p>
        </>
      )}
    </div>
  );
}
