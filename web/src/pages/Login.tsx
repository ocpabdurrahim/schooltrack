import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { auth } from '../firebase';
import { lastEmail, rememberEmail } from '../data/signin';

/**
 * Sign in. There is no "create an account" here any more.
 *
 * Staff accounts are made by an administrator on the Users page, who hands
 * the password over. A school knows who its teachers are; letting strangers
 * make accounts only ever produced rows for an administrator to decline.
 *
 * The one self-service left is the reset link, because the alternative is a
 * school locked out of its own records -- see data/lockout.ts.
 */
export default function Login() {
  // Whoever signed in on this device last. The password box stays empty --
  // that one is the browser's password manager to fill, not ours to keep.
  const [email, setEmail] = useState(lastEmail());
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNote('');

    const address = email.trim().toLowerCase();
    try {
      await signInWithEmailAndPassword(auth, address, password);
      // Only now, with the address proved to work. Remembering what was
      // merely typed would prefill a typo for ever.
      rememberEmail(address);
      // No setBusy(false): signing in unmounts this page.
    } catch {
      // Deliberately one message for every failure: saying "no such account"
      // tells a stranger which addresses exist.
      setError('That email and password did not match.');
      setBusy(false);
    }
  }

  async function forgot() {
    const address = email.trim().toLowerCase();
    if (!address) {
      setError('Type your email address in the box first, then ask for the link.');
      return;
    }
    setBusy(true);
    setError('');
    setNote('');
    try {
      await sendPasswordResetEmail(auth, address);
    } catch {
      // Swallowed on purpose -- see the message below.
    }
    // The same words whether or not that address has an account. Firebase
    // answers auth/user-not-found, and passing that on would turn this box
    // into a way of asking which of a school's addresses are real.
    setNote(`If ${address} has an account, a link to choose a new password is on its `
            + 'way. It expires in an hour, and it may land in the spam folder.');
    setBusy(false);
  }

  return (
    <div className="wrap">
      <div className="card" style={{ maxWidth: 380, margin: '60px auto' }}>
        <h1>SchoolTrack</h1>
        <h2>Sign in to continue</h2>

        <form onSubmit={submit}>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="username" required
                 value={email} onChange={(e) => setEmail(e.target.value)} />

          <label htmlFor="password">Password</label>
          <input id="password" type="password" required autoComplete="current-password"
                 value={password} onChange={(e) => setPassword(e.target.value)} />

          <button type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>

          {error && <div className="err">{error}</div>}
          {note && (
            <div style={{ color: 'var(--accent)', fontSize: 14, marginTop: 10 }}>{note}</div>
          )}
        </form>

        <p style={{ fontSize: 14, marginTop: 14 }}>
          <button className="link" type="button" onClick={forgot} disabled={busy}>
            Forgot your password?
          </button>
        </p>

        <p style={{ fontSize: 14, marginTop: 18, color: 'var(--muted)' }}>
          On a phone? <Link to="/app">Get the Android app</Link> — same account,
          same records.
        </p>

        {/* Most people arriving here want a result or a notice, not an
            account. Saying so on the sign-in page saves them asking. */}
        <p style={{ fontSize: 14, marginTop: 10, color: 'var(--muted)' }}>
          Looking for a result, a notice or an exam routine?{' '}
          <Link to="/p">Open the public page</Link> — no account needed.
        </p>

        <p style={{ fontSize: 14, marginTop: 18, color: 'var(--muted)' }}>
          No account? Accounts are made by the school. Ask your administrator —
          they create it and give you the password.
        </p>
      </div>
    </div>
  );
}
