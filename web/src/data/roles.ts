/**
 * HEAD_TEACHER is an administrator in every way except one: removing a
 * user (member or guardian) stays with ADMIN. The rules enforce the same
 * line -- see isAdmin / isFullAdmin in firebase/firestore.rules.
 */
export const isAdminRole = (role: string | undefined | null): boolean =>
  role === 'ADMIN' || role === 'HEAD_TEACHER';
