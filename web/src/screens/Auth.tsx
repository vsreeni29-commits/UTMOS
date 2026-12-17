import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAction } from '../store';
import { ErrorBox } from '../components/ui';

export function AuthScreen({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [withDemo, setWithDemo] = useState(true);
  const act = useAction();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void act.run(async () => {
      if (mode === 'login') await api.post('/auth/login', { email, password });
      else
        await api.post('/auth/register', {
          email,
          password,
          withDemo,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
      onDone();
    });
  };

  return (
    <div className="auth-wrap">
      <form className="auth sheet stack" onSubmit={submit} noValidate>
        <div>
          <h1>UTMOS</h1>
          <p className="muted">
            A notebook for learning technical concepts properly: diagnose, practise, prove it with evidence, and keep it with spaced review.
          </p>
        </div>
        <div className="seg" role="group" aria-label="Account">
          <button type="button" aria-pressed={mode === 'login'} onClick={() => setMode('login')}>
            Sign in
          </button>
          <button type="button" aria-pressed={mode === 'register'} onClick={() => setMode('register')}>
            Create account
          </button>
        </div>
        <label className="field">
          <span>Email</span>
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            minLength={10}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {mode === 'register' && <span className="hint">At least 10 characters.</span>}
        </label>
        {mode === 'register' && (
          <label className="check">
            <input type="checkbox" checked={withDemo} onChange={(e) => setWithDemo(e.target.checked)} />
            <span>Start with the three demo concepts (HTTP, async C#/.NET, distributed systems). You can reset later.</span>
          </label>
        )}
        <ErrorBox error={act.error} />
        <button type="submit" className="btn primary" disabled={act.pending}>
          {act.pending ? 'Working…' : mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
      </form>
    </div>
  );
}
