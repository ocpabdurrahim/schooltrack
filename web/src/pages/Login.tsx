import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { auth } from '../firebase';
import { lastEmail, rememberEmail } from '../data/signin';
import LanguageToggle from '../components/LanguageToggle';
import { bi, useLang } from '../i18n';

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
  const lang = useLang();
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
      setError(bi(
        'That email and password did not match.',
        'ইমেইল বা পাসওয়ার্ড সঠিক নয়।',
        lang,
      ));
      setBusy(false);
    }
  }

  async function forgot() {
    const address = email.trim().toLowerCase();
    if (!address) {
      setError(bi(
        'Type your email address in the box first, then ask for the link.',
        'আগে বক্সে আপনার ইমেইল লিখুন, তারপর রিসেট লিংক চান।',
        lang,
      ));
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
    setNote(bi(
      `If ${address} has an account, a link to choose a new password is on its `
        + 'way. It expires in an hour, and it may land in the spam folder.',
      `${address} নামে কোনো অ্যাকাউন্ট থাকলে নতুন পাসওয়ার্ড সেট করার লিংক পাঠানো হয়েছে। এটি ১ ঘণ্টার মধ্যে মেয়াদোত্তীর্ণ হবে এবং স্প্যাম ফোল্ডারেও যেতে পারে।`,
      lang,
    ));
    setBusy(false);
  }

  return (
    <div className="wrap">
      <div className="card" style={{ maxWidth: 380, margin: '60px auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h1 style={{ margin: 0 }}>SchoolTrack</h1>
          <LanguageToggle />
        </div>
        <h2>{bi('Sign in to continue', 'চালিয়ে যেতে সাইন ইন করুন', lang)}</h2>

        <form onSubmit={submit}>
          <label htmlFor="email">{bi('Email', 'ইমেইল', lang)}</label>
          <input id="email" type="email" autoComplete="username" required
                 value={email} onChange={(e) => setEmail(e.target.value)} />

          <label htmlFor="password">{bi('Password', 'পাসওয়ার্ড', lang)}</label>
          <input id="password" type="password" required autoComplete="current-password"
                 value={password} onChange={(e) => setPassword(e.target.value)} />

          <button type="submit" disabled={busy}>
            {busy ? bi('Signing in…', 'সাইন ইন হচ্ছে…', lang) : bi('Sign in', 'সাইন ইন', lang)}
          </button>

          {error && <div className="err">{error}</div>}
          {note && (
            <div style={{ color: 'var(--accent)', fontSize: 14, marginTop: 10 }}>{note}</div>
          )}
        </form>

        <p style={{ fontSize: 14, marginTop: 14 }}>
          <button className="link" type="button" onClick={forgot} disabled={busy}>
            {bi('Forgot your password?', 'পাসওয়ার্ড ভুলে গেছেন?', lang)}
          </button>
        </p>

        <p style={{ fontSize: 14, marginTop: 18, color: 'var(--muted)' }}>
          {lang === 'bn' ? (
            <>ফোনে ব্যবহার করছেন? <Link to="/app">অ্যান্ড্রয়েড অ্যাপ নিন</Link> — একই
              অ্যাকাউন্ট, একই তথ্য।</>
          ) : (
            <>On a phone? <Link to="/app">Get the Android app</Link> — same account,
              same records.</>
          )}
        </p>

        {/* Most people arriving here want a result or a notice, not an
            account. Saying so on the sign-in page saves them asking. */}
        <p style={{ fontSize: 14, marginTop: 10, color: 'var(--muted)' }}>
          {lang === 'bn' ? (
            <>ফলাফল, নোটিশ বা পরীক্ষার রুটিন খুঁজছেন?{' '}
              <Link to="/p">পাবলিক পেজ খুলুন</Link> — অ্যাকাউন্ট লাগবে না।</>
          ) : (
            <>Looking for a result, a notice or an exam routine?{' '}
              <Link to="/p">Open the public page</Link> — no account needed.</>
          )}
        </p>

        <p style={{ fontSize: 14, marginTop: 18, color: 'var(--muted)' }}>
          {bi(
            'No account? Accounts are made by the school. Ask your administrator — they create it and give you the password.',
            'অ্যাকাউন্ট নেই? অ্যাকাউন্ট বিদ্যালয় থেকে তৈরি করা হয়। আপনার অ্যাডমিনকে বলুন — তিনি অ্যাকাউন্ট তৈরি করে পাসওয়ার্ড দেবেন।',
            lang,
          )}
        </p>
      </div>
    </div>
  );
}
