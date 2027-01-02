import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { SCHOOL_ID, auth, db } from './firebase';

export type Role = 'ADMIN' | 'HEAD_TEACHER' | 'TEACHER' | 'CLASS_TEACHER' | 'ACCOUNTS' | 'OFFICE';

export function roleLabel(role: string): string {
  switch (role) {
    case 'ADMIN': return 'Administrator';
    case 'HEAD_TEACHER': return 'Head Teacher';
    case 'CLASS_TEACHER': return 'Class Teacher';
    case 'TEACHER': return 'Teacher';
    case 'ACCOUNTS': return 'Accounts';
    case 'OFFICE': return 'Office';
    default: return role;
  }
}

export type Access =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'staff'; role: Role; name: string; email: string; teaches: string[] }
  | { kind: 'guardian'; name: string; email: string; studentIds: string[] }
  | { kind: 'none'; email: string };   // signed in, but nobody has granted access

type Ctx = { user: User | null; access: Access; logout: () => Promise<void> };

const AuthCtx = createContext<Ctx>({
  user: null,
  access: { kind: 'loading' },
  logout: async () => {},
});

export const useAuth = () => useContext(AuthCtx);

/**
 * Resolves who the signed-in person is, in the same order the rules do:
 * a staff member first, then a guardian, then nobody.
 *
 * Access is never inferred from the account itself — it comes from
 * members/{email} or guardians/{email}, which only an administrator can write
 * (data-model.md §2). Signing in successfully grants nothing on its own.
 */
async function resolveAccess(user: User): Promise<Access> {
  const email = (user.email ?? '').toLowerCase();
  if (!email) return { kind: 'none', email: '' };

  // EACH LOOKUP IS TRIED SEPARATELY, because a refusal is a normal answer
  // here, not a failure. A guardian is not allowed to read `members` at all,
  // so letting that denial escape would end the chain before the guardian
  // lookup ran — every parent would be told they had no access.
  const read = async (collection: 'members' | 'guardians') => {
    try {
      return await getDoc(doc(db, 'schools', SCHOOL_ID, collection, email));
    } catch {
      return null;   // denied: this person is simply not that kind of user
    }
  };

  const member = await read('members');
  if (member?.exists()) {
    const m = member.data();
    if (m.active === true && m.deleted !== true) {
      return {
        kind: 'staff', role: m.role as Role, name: m.name ?? email, email,
        teaches: Array.isArray(m.teaches) ? (m.teaches as string[]) : [],
      };
    }
  }

  const guardian = await read('guardians');
  if (guardian?.exists()) {
    const g = guardian.data();
    if (g.active === true && g.deleted !== true) {
      return {
        kind: 'guardian',
        name: g.name ?? email,
        email,
        studentIds: (g.studentIds ?? []) as string[],
      };
    }
  }

  return { kind: 'none', email };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [access, setAccess] = useState<Access>({ kind: 'loading' });

  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (!u) {
        setAccess({ kind: 'signedOut' });
        return;
      }
      setAccess({ kind: 'loading' });
      try {
        setAccess(await resolveAccess(u));
      } catch {
        // A rules denial here means no access record exists for this account.
        setAccess({ kind: 'none', email: (u.email ?? '').toLowerCase() });
      }
    });
  }, []);

  /**
   * Keeps a staff record LIVE.
   *
   * Access used to be read once at sign-in, which was fine while a record
   * only said yes or no. It now carries `teaches`, so an administrator
   * giving a teacher a paper while that teacher was signed in changed
   * nothing until their next sign-in — they would be told they had no
   * papers while looking at the assignment being made.
   *
   * One listener, on the one document that decides it, and only for staff:
   * a guardian may not read `members` at all, so pointing a listener there
   * would produce nothing but a refusal. Losing access now takes effect at
   * once too, rather than at the next sign-in.
   */
  const staffEmail = access.kind === 'staff' ? access.email : '';
  useEffect(() => {
    if (!staffEmail) return;
    return onSnapshot(
      doc(db, 'schools', SCHOOL_ID, 'members', staffEmail),
      (snap) => {
        if (!snap.exists()) return;
        const m = snap.data();
        if (m.active !== true || m.deleted === true) {
          setAccess({ kind: 'none', email: staffEmail });
          return;
        }
        setAccess({
          kind: 'staff',
          role: m.role as Role,
          name: m.name ?? staffEmail,
          email: staffEmail,
          teaches: Array.isArray(m.teaches) ? (m.teaches as string[]) : [],
        });
      },
      // A refusal on the listener is not a reason to throw somebody out:
      // they are signed in and already resolved. Leave them as they are.
      () => {},
    );
  }, [staffEmail]);

  const value = useMemo<Ctx>(
    () => ({ user, access, logout: () => signOut(auth) }),
    [user, access],
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
