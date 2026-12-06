import { useEffect, useState, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { BookOpen, Mail, ShieldCheck } from 'lucide-react';
import App from './App';
import { authClient, currentUser, hosted } from './api';

type Mode = 'login' | 'register' | 'forgot' | 'reset' | 'verify';
const pendingInviteKey = 'notera.pending-invite';
function preservePendingInvite() {
  const token = sessionStorage.getItem(pendingInviteKey);
  if (!token) return;
  const url = new URL(location.href);
  if (!new URLSearchParams(url.hash.slice(1)).has('join')) url.hash = 'join=' + encodeURIComponent(token);
  history.replaceState({}, '', url.pathname + url.search + url.hash);
  sessionStorage.removeItem(pendingInviteKey);
}

function friendlyError(message: string) {
  if (/invalid login credentials/i.test(message)) return 'That email and password do not match.';
  if (/email not confirmed/i.test(message)) return 'Verify your email before signing in.';
  if (/user already registered/i.test(message)) return 'An account with this email already exists. Try signing in.';
  if (/password should be at least/i.test(message)) return 'Choose a password with at least 8 characters.';
  return message;
}

function AuthScreen({ onDemo, onAuthenticated, recovery, upgradeUser }: {
  onDemo: () => void;
  onAuthenticated: (user: User) => void;
  recovery: boolean;
  upgradeUser: User | null;
}) {
  const [mode, setMode] = useState<Mode>(recovery ? 'reset' : upgradeUser ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (recovery) setMode('reset');
  }, [recovery]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const supabase = await authClient();
      if (mode === 'register') {
        const invite = new URLSearchParams(location.hash.slice(1)).get('join') ||
          new URLSearchParams(location.search).get('invite');
        if (invite) sessionStorage.setItem(pendingInviteKey, invite);
        if (upgradeUser) {
          const { data, error: authError } = await supabase.auth.updateUser({
              email: email.trim(),
              password,
              data: { display_name: name.trim() },
            })
          if (authError) throw authError;
          if (data.user.is_anonymous || !data.user.email_confirmed_at) {
            setMode('verify');
            setMessage('Check your inbox for a verification link to finish securing your account.');
          } else onAuthenticated(data.user);
        } else {
          const { data, error: authError } = await supabase.auth.signUp({
              email: email.trim(),
              password,
              options: {
                data: { display_name: name.trim() },
                emailRedirectTo: window.location.origin,
              },
            });
          if (authError) throw authError;
          if (data.user && data.session) onAuthenticated(data.user);
          else {
            setMode('verify');
            setMessage('Check your inbox for a verification link to finish creating your account.');
          }
        }
      } else if (mode === 'forgot') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin + '/?auth=reset',
        });
        if (authError) throw authError;
        setMessage('If an account exists for that email, a password reset link is on its way.');
      } else if (mode === 'reset') {
        const { data, error: authError } = await supabase.auth.updateUser({ password });
        if (authError) throw authError;
        if (!data.user) throw new Error('Your password could not be updated. Open the reset link again.');
        onAuthenticated(data.user);
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (authError) throw authError;
        if (data.user) onAuthenticated(data.user);
      }
    } catch (reason) {
      setError(friendlyError(reason instanceof Error ? reason.message : 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setBusy(true);
    setError('');
    try {
      const invite = new URLSearchParams(location.hash.slice(1)).get('join') ||
        new URLSearchParams(location.search).get('invite');
      if (invite) sessionStorage.setItem(pendingInviteKey, invite);
      const supabase = await authClient();
      const { error: authError } = upgradeUser
        ? await supabase.auth.linkIdentity({
            provider: 'google',
            options: { redirectTo: window.location.origin },
          })
        : await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: window.location.origin },
          });
      if (authError) throw authError;
    } catch (reason) {
      setError(friendlyError(reason instanceof Error ? reason.message : 'Google sign-in could not be started.'));
      setBusy(false);
    }
  }

  const heading = mode === 'register' ? (upgradeUser ? 'Secure your existing notes' : 'Create your account')
    : mode === 'forgot' ? 'Reset your password'
      : mode === 'reset' ? 'Choose a new password'
        : mode === 'verify' ? 'Verify your email'
          : 'Welcome back';
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-heading">
        <div className="auth-brand">
          <img src="/notebook.svg" alt="" />
          <span>Notera</span>
        </div>
        <p className="auth-tagline">Knowledge, together.</p>
        <h1 id="auth-heading">{heading}</h1>
        {upgradeUser && mode !== 'verify' && (
          <p className="auth-success">Link this existing guest session to an email or Google account to keep your current study groups.</p>
        )}
        {mode === 'verify' ? (
          <div className="auth-message">
            <Mail size={24} />
            <p>{message}</p>
            <button className="text-button" onClick={() => { setMode('login'); setMessage(''); }}>
              Back to sign in
            </button>
          </div>
        ) : (
          <>
            {(mode === 'login' || mode === 'register') && (
              <button className="btn secondary auth-google" disabled={busy} onClick={() => void google()}>
                <span className="google-mark" aria-hidden="true">G</span>
                Continue with Google
              </button>
            )}
            {(mode === 'login' || mode === 'register') && <div className="auth-divider"><span>or with email</span></div>}
            <form onSubmit={(event) => void submit(event)}>
              {mode === 'register' && !upgradeUser && (
                <label className="field">
                  Display name
                  <input autoComplete="name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
                </label>
              )}
              {mode !== 'reset' && (
                <label className="field">
                  Email address
                  <input
                    autoComplete="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
              )}
              {(mode === 'login' || mode === 'register' || mode === 'reset') && (
                <label className="field">
                  {mode === 'reset' ? 'New password' : 'Password'}
                  <input
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    type="password"
                    minLength={8}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
              )}
              {error && <p className="error" role="alert">{error}</p>}
              {message && <p className="auth-success" role="status">{message}</p>}
              <button className="btn primary auth-submit" disabled={busy} type="submit">
                {busy ? 'Please wait…' : mode === 'register' ? (upgradeUser ? 'Link email account' : 'Create account')
                  : mode === 'forgot' ? 'Send reset link'
                    : mode === 'reset' ? 'Update password' : 'Sign in'}
              </button>
            </form>
            {mode === 'login' && (
              <div className="auth-links">
                <button className="text-button" onClick={() => { setMode('forgot'); setMessage(''); }}>Forgot password?</button>
                <span>New to Notera? <button className="text-button" onClick={() => { setMode('register'); setMessage(''); }}>Create account</button></span>
              </div>
            )}
            {mode === 'register' && (
              <p className="auth-switch">Already have an account? <button className="text-button" onClick={() => setMode('login')}>Sign in</button></p>
            )}
            {(mode === 'forgot' || mode === 'reset') && (
              <p className="auth-switch"><button className="text-button" onClick={() => setMode('login')}>Back to sign in</button></p>
            )}
          </>
        )}
        <div className="auth-demo">
          <span><ShieldCheck size={15} /> Private groups stay private.</span>
          <button className="btn secondary" onClick={onDemo}><BookOpen size={16} /> Explore demo</button>
        </div>
      </section>
    </main>
  );
}

export default function AuthGate() {
  const [user, setUser] = useState<User | null>(null);
  const [upgradeUser, setUpgradeUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(hosted);
  const [recovery, setRecovery] = useState(new URLSearchParams(location.search).get('auth') === 'reset');
  const [demo, setDemo] = useState(false);
  function updateIdentity(candidate: User | null) {
    if (candidate?.is_anonymous) {
      setUpgradeUser(candidate);
      setUser(null);
    } else {
      setUpgradeUser(null);
      setUser(candidate);
    }
  }

  useEffect(() => {
    if (!hosted) return;
    let active = true;
    let cleanup = () => {};
    void currentUser()
      .then((current) => {
        if (active) {
          updateIdentity(current);
          if (current) preservePendingInvite();
        }
      })
      .catch(() => { if (active) updateIdentity(null); })
      .finally(() => { if (active) setLoading(false); });
    void authClient().then((supabase) => {
      if (!active) return;
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        updateIdentity(session?.user || null);
        if (event === 'PASSWORD_RECOVERY') setRecovery(true);
        if (session?.user && !session.user.is_anonymous) preservePendingInvite();
      });
      const unsubscribe = () => data.subscription.unsubscribe();
      cleanup = unsubscribe;
    }).catch(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; cleanup(); };
  }, []);

  if (demo) return <App key="demo" demoMode onExitDemo={() => setDemo(false)} />;
  if (!hosted) return <App key="app" onExploreDemo={() => setDemo(true)} />;
  if (loading) return <main className="auth-page"><div className="auth-loading" role="status">Restoring your secure session…</div></main>;
  if (user && !recovery) return <App key="account" user={user} />;
  return <AuthScreen onDemo={() => setDemo(true)} onAuthenticated={(authenticated) => {
    if (authenticated.is_anonymous) {
      setUpgradeUser(authenticated);
      return;
    }
    preservePendingInvite();
    setUpgradeUser(null);
    setUser(authenticated);
    setRecovery(false);
    const url = new URL(location.href);
    url.searchParams.delete('auth');
    history.replaceState({}, '', url.pathname + url.search + url.hash);
  }} recovery={recovery} upgradeUser={upgradeUser} />;
}
