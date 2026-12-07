/**
 * The one thing the sign-in screen remembers: which address signed in last.
 *
 * Not the password. There is nowhere in a browser to put a password that is
 * safer than the browser's own manager, which already offers to keep it and
 * already guards it behind the device's lock. Writing it into localStorage
 * would hand an account that reads every child's record to anything that can
 * read this origin's storage, and to any machine the profile is synced to.
 * The form says `autoComplete="current-password"`, which is how the manager
 * is invited in; this file does the remaining half, so the address box is not
 * blank on a device somebody signs in to twice.
 *
 * An email address is not a secret in that sense -- it is printed on the
 * school's own letterhead -- but it is still per device, deliberately. A
 * shared office machine ends up with whoever used it last, which is exactly
 * what every webmail does.
 *
 * The twin of SignInMemory.kt, which does the same for the phone.
 */

const KEY = 'schooltrack.signin.email';

/**
 * What is worth keeping out of what was typed: the address exactly as the
 * app itself would send it, or nothing at all.
 *
 * Pure, so the rule can be tested where there is no browser to store it in.
 * The trim-and-lowercase is not cosmetic -- Login.tsx signs in with the
 * address in that form, so remembering the raw typing would prefill a box
 * that does not match what was actually used.
 */
export function worthRemembering(typed: string): string {
  const address = typed.trim().toLowerCase();
  // The cheapest possible check, on purpose. This decides what to PREFILL,
  // not who may sign in; a stricter rule here would only mean a returning
  // teacher with an unusual address gets an empty box for no benefit.
  return address.includes('@') ? address : '';
}

/** The address to put in the box, or '' for a device that has none. */
export function lastEmail(): string {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';                          // private window, blocked storage
  }
}

/** Keep it, but only once it has actually worked. */
export function rememberEmail(typed: string) {
  const address = worthRemembering(typed);
  if (!address) return;
  try {
    localStorage.setItem(KEY, address);
  } catch { /* the address simply will not be remembered */ }
}

/** Forget it. Nothing calls this yet; signing out deliberately does NOT,
 *  because being signed out is the moment the prefill is worth having. */
export function forgetEmail() {
  try {
    localStorage.removeItem(KEY);
  } catch { /* nothing to forget */ }
}
