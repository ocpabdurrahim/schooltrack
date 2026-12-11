/**
 * Making an account for somebody else, and helping them back in.
 *
 * There is no "create this other person an account" call in the Firebase
 * client SDK. createUserWithEmailAndPassword signs the NEW user in, which
 * would sign the administrator straight out of their own session in the
 * middle of the Users page. The way round it is a SECOND Firebase app --
 * same project, its own auth instance, its own session -- made for the one
 * call and thrown away after. The administrator's sign-in lives on the
 * default app and is never touched.
 *
 * Setting somebody else's password has no client-side equivalent at all.
 * That needs the Admin SDK on a server, which here would mean Cloud
 * Functions and a billing plan on every school's project. So the
 * administrator sets the password ONCE, when the account is made, and
 * afterwards sends a reset link instead -- which is what sendResetLink is.
 *
 * This file has a twin: android/.../data/StaffAccounts.kt.
 */
import { deleteApp, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  inMemoryPersistence,
  initializeAuth,
  sendPasswordResetEmail,
} from 'firebase/auth';
import { auth, firebaseConfig } from '../firebase';

export type NewAccount = { email: string; password: string };

/** Firebase's code, in words a school office can act on. */
export function accountProblem(code: string): string {
  if (code === 'auth/email-already-in-use') {
    return 'There is already an account with that email — add them to the staff list below instead.';
  }
  if (code === 'auth/weak-password') return 'Pick a longer password — at least six characters.';
  if (code === 'auth/invalid-email') return 'That email address does not look right.';
  if (code === 'auth/operation-not-allowed') {
    return 'Account creation is switched off for this Firebase project.';
  }
  if (code === 'auth/network-request-failed') {
    return 'No connection. Try again when the signal is back.';
  }
  return 'That account could not be created.';
}

/**
 * Create the sign-in account. It grants nothing yet: the member record
 * written next to it is what actually lets the person in.
 */
export async function createStaffAccount({ email, password }: NewAccount): Promise<void> {
  const address = email.trim().toLowerCase();
  // A unique name, so this can never collide with the default app even if
  // two accounts are made in the same second.
  const second = initializeApp(firebaseConfig, `staff-${Date.now()}-${Math.random()}`);
  try {
    // inMemoryPersistence: this session exists for one call. Written to
    // IndexedDB it would outlive the page and muddle the next sign-in.
    const secondAuth = initializeAuth(second, { persistence: inMemoryPersistence });
    if (import.meta.env.MODE === 'emulator') {
      connectAuthEmulator(secondAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
    }
    await createUserWithEmailAndPassword(secondAuth, address, password);
  } catch (e: unknown) {
    throw new Error(accountProblem((e as { code?: string }).code ?? ''));
  } finally {
    // Even when the call failed: a half-made app would leak across retries.
    await deleteApp(second);
  }
}

/** Email somebody a link to choose a new password for themselves. */
export async function sendResetLink(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}
