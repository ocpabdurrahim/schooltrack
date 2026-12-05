/**
 * Asking to be let in.
 *
 * A new teacher makes their own account, confirms their address, and leaves
 * a request here. An administrator then approves it with one press, instead
 * of retyping an email they were sent on paper.
 *
 * THE REQUEST GRANTS NOTHING. Access comes, as it always has, from
 * members/{email}, which only an administrator may write. This collection is
 * a queue of notes, and the rules pin every field of them: the asker's own
 * address as the id, their own address in the body, a name, a short note,
 * and a status that can only read PENDING when they write it. Nobody can
 * approve themselves, and nobody can name their own role.
 */
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { SCHOOL_ID, db } from '../firebase';

const school = () => doc(db, 'schools', SCHOOL_ID);

export type JoinRequest = {
  email: string;
  name: string;
  /** In their own words: which classes and subjects they teach. */
  note: string;
  status: 'PENDING' | 'DECLINED';
};

export const NAME_MAX = 80;
export const NOTE_MAX = 300;

/**
 * What is wrong with this request, or '' if nothing is.
 *
 * The same limits the rules enforce, said in words rather than as a refusal.
 * Keeping them here means the page can refuse first and explain properly.
 */
export function faultInRequest(r: { name: string; note: string }): string {
  const name = r.name.trim();
  if (!name) return 'Please give your name, so the school knows who is asking.';
  if (name.length > NAME_MAX) return `That name is too long — ${NAME_MAX} letters at most.`;
  if (r.note.trim().length > NOTE_MAX) return `Please keep it under ${NOTE_MAX} letters.`;
  return '';
}

export async function askForAccess(email: string, name: string, note: string) {
  const id = email.trim().toLowerCase();
  await setDoc(doc(school(), 'joinRequests', id), {
    email: id,
    name: name.trim(),
    note: note.trim(),
    status: 'PENDING',
    updatedAt: serverTimestamp(),
  });
}

/** Their own request, so the page can say "still waiting" rather than ask twice. */
export async function myRequest(email: string): Promise<JoinRequest | null> {
  try {
    const snap = await getDoc(doc(school(), 'joinRequests', email.trim().toLowerCase()));
    return snap.exists() ? ({ ...(snap.data() as JoinRequest), email: snap.id }) : null;
  } catch {
    return null;   // not signed in, or not theirs: the page simply offers the form
  }
}

export async function listJoinRequests(): Promise<JoinRequest[]> {
  const snap = await getDocs(query(collection(school(), 'joinRequests')));
  return snap.docs
    .map((d) => ({ ...(d.data() as Omit<JoinRequest, 'email'>), email: d.id }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Turned down, but kept: otherwise the same person asks again every week. */
export async function declineRequest(email: string) {
  await setDoc(
    doc(school(), 'joinRequests', email),
    { status: 'DECLINED', updatedAt: serverTimestamp() },
    { merge: true },
  );
}

/** Once they are a member the note has done its job. */
export async function removeRequest(email: string) {
  await deleteDoc(doc(school(), 'joinRequests', email));
}
