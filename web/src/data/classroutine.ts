import { doc, getDoc, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import { SCHOOL_ID, db } from '../firebase';

const school = () => doc(db, 'schools', SCHOOL_ID);

export type WeekDayCode = 'SUN' | 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT';

export const ALL_WEEK_DAYS: { code: WeekDayCode; label: string; shortLabel: string }[] = [
  { code: 'SUN', label: 'Sunday', shortLabel: 'Sun' },
  { code: 'MON', label: 'Monday', shortLabel: 'Mon' },
  { code: 'TUE', label: 'Tuesday', shortLabel: 'Tue' },
  { code: 'WED', label: 'Wednesday', shortLabel: 'Wed' },
  { code: 'THU', label: 'Thursday', shortLabel: 'Thu' },
  { code: 'FRI', label: 'Friday', shortLabel: 'Fri' },
  { code: 'SAT', label: 'Saturday', shortLabel: 'Sat' },
];

export type RoutinePeriod = {
  periodNo: number;
  label: string;
  startTime: string;
  endTime: string;
  isBreak?: boolean;
};

export type ClassRoutineSlot = {
  day: WeekDayCode;
  periodNo: number;
  classId: string;
  subjectId: string;
  subjectName: string;
  teacherEmail?: string;
  teacherName?: string;
  room?: string;
};

export type ClassRoutineDoc = {
  periods: RoutinePeriod[];
  slots: ClassRoutineSlot[];
};

export const DEFAULT_PERIODS: RoutinePeriod[] = [
  { periodNo: 1, label: '1st Period', startTime: '10:00', endTime: '10:45', isBreak: false },
  { periodNo: 2, label: '2nd Period', startTime: '10:45', endTime: '11:30', isBreak: false },
  { periodNo: 3, label: '3rd Period', startTime: '11:30', endTime: '12:15', isBreak: false },
  { periodNo: 4, label: '4th Period', startTime: '12:15', endTime: '13:00', isBreak: false },
  { periodNo: 5, label: 'Tiffin Break', startTime: '13:00', endTime: '13:30', isBreak: true },
  { periodNo: 6, label: '5th Period', startTime: '13:30', endTime: '14:15', isBreak: false },
  { periodNo: 7, label: '6th Period', startTime: '14:15', endTime: '15:00', isBreak: false },
];

export function dayLabel(code: string): string {
  return ALL_WEEK_DAYS.find((d) => d.code === code)?.label ?? code;
}

export function activeWeekDays(weekendDays: readonly string[] = ['FRI', 'SAT']): WeekDayCode[] {
  const off = new Set(weekendDays.map((d) => d.trim().toUpperCase()));
  const open = ALL_WEEK_DAYS.map((d) => d.code).filter((c) => !off.has(c));
  return open.length > 0 ? open : ['SUN', 'MON', 'TUE', 'WED', 'THU'];
}

export function sortPeriods(periods: readonly RoutinePeriod[]): RoutinePeriod[] {
  return [...periods].sort(
    (a, b) => a.periodNo - b.periodNo || a.startTime.localeCompare(b.startTime),
  );
}

const DAY_INDEX = new Map<string, number>(ALL_WEEK_DAYS.map((d, i) => [d.code, i]));

export function sortClassRoutineSlots(slots: readonly ClassRoutineSlot[]): ClassRoutineSlot[] {
  return [...slots].sort(
    (a, b) =>
      (DAY_INDEX.get(a.day) ?? 99) - (DAY_INDEX.get(b.day) ?? 99) ||
      a.periodNo - b.periodNo ||
      a.classId.localeCompare(b.classId),
  );
}

export function withClassSlot(
  routine: ClassRoutineDoc,
  slot: ClassRoutineSlot,
): ClassRoutineDoc {
  const normalized: ClassRoutineSlot = {
    ...slot,
    teacherEmail: slot.teacherEmail?.trim().toLowerCase() ?? '',
    teacherName: slot.teacherName?.trim() ?? '',
    room: slot.room?.trim() ?? '',
  };
  return {
    periods: sortPeriods(routine.periods),
    slots: sortClassRoutineSlots([
      ...routine.slots.filter(
        (s) => !(s.day === normalized.day && s.periodNo === normalized.periodNo && s.classId === normalized.classId),
      ),
      normalized,
    ]),
  };
}

export function withoutClassSlot(
  routine: ClassRoutineDoc,
  day: WeekDayCode,
  periodNo: number,
  classId: string,
): ClassRoutineDoc {
  return {
    periods: sortPeriods(routine.periods),
    slots: sortClassRoutineSlots(
      routine.slots.filter(
        (s) => !(s.day === day && s.periodNo === periodNo && s.classId === classId),
      ),
    ),
  };
}

export function findRoutineConflicts(
  slots: readonly ClassRoutineSlot[],
  candidate: ClassRoutineSlot,
  classLabelFor: (classId: string) => string = (id) => id,
): string[] {
  const conflicts: string[] = [];
  const candTeacher = candidate.teacherEmail?.trim().toLowerCase() ?? '';
  const candRoom = candidate.room?.trim().toLowerCase() ?? '';

  for (const s of slots) {
    if (s.day !== candidate.day || s.periodNo !== candidate.periodNo) continue;
    if (s.classId === candidate.classId) continue;

    const existingTeacher = s.teacherEmail?.trim().toLowerCase() ?? '';
    if (candTeacher && existingTeacher && candTeacher === existingTeacher) {
      const teacherDisplay = candidate.teacherName?.trim() || s.teacherName?.trim() || candTeacher;
      conflicts.push(
        `${teacherDisplay} is already assigned to ${classLabelFor(s.classId)} on ${dayLabel(candidate.day)} (Period ${candidate.periodNo}).`,
      );
    }

    const existingRoom = s.room?.trim().toLowerCase() ?? '';
    if (candRoom && existingRoom && candRoom === existingRoom) {
      conflicts.push(
        `Room ${candidate.room?.trim()} is already used by ${classLabelFor(s.classId)} on ${dayLabel(candidate.day)} (Period ${candidate.periodNo}).`,
      );
    }
  }
  return conflicts;
}

export function teacherTimetable(
  slots: readonly ClassRoutineSlot[],
  teacherEmail: string,
): ClassRoutineSlot[] {
  const target = teacherEmail.trim().toLowerCase();
  if (!target) return [];
  return sortClassRoutineSlots(
    slots.filter((s) => (s.teacherEmail ?? '').trim().toLowerCase() === target),
  );
}

// ---------------------------------------------------------------------------
// Firestore persistence in schools/{s}/settings/classRoutine

function normalizeRoutineDoc(raw?: Partial<ClassRoutineDoc> | null): ClassRoutineDoc {
  const periods = raw?.periods?.length ? sortPeriods(raw.periods) : [...DEFAULT_PERIODS];
  const slots = raw?.slots ? sortClassRoutineSlots(raw.slots) : [];
  return { periods, slots };
}

export async function getClassRoutine(): Promise<ClassRoutineDoc> {
  const snap = await getDoc(doc(school(), 'settings', 'classRoutine'));
  return snap.exists() ? normalizeRoutineDoc(snap.data() as Partial<ClassRoutineDoc>) : normalizeRoutineDoc(null);
}

export async function saveClassRoutinePeriods(periods: readonly RoutinePeriod[]): Promise<ClassRoutineDoc> {
  const ref = doc(school(), 'settings', 'classRoutine');
  const sorted = sortPeriods(periods);
  return await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = normalizeRoutineDoc(snap.exists() ? (snap.data() as Partial<ClassRoutineDoc>) : null);
    const validNos = new Set(sorted.filter((p) => !p.isBreak).map((p) => p.periodNo));
    const next: ClassRoutineDoc = {
      periods: sorted,
      slots: current.slots.filter((s) => validNos.has(s.periodNo)),
    };
    tx.set(ref, { periods: next.periods, slots: next.slots, updatedAt: serverTimestamp() });
    return next;
  });
}

export async function setClassRoutineSlot(slot: ClassRoutineSlot): Promise<ClassRoutineDoc> {
  const ref = doc(school(), 'settings', 'classRoutine');
  return await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = normalizeRoutineDoc(snap.exists() ? (snap.data() as Partial<ClassRoutineDoc>) : null);
    const next = withClassSlot(current, slot);
    tx.set(ref, { periods: next.periods, slots: next.slots, updatedAt: serverTimestamp() });
    return next;
  });
}

export async function dropClassRoutineSlot(
  day: WeekDayCode,
  periodNo: number,
  classId: string,
): Promise<ClassRoutineDoc> {
  const ref = doc(school(), 'settings', 'classRoutine');
  return await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = normalizeRoutineDoc(snap.exists() ? (snap.data() as Partial<ClassRoutineDoc>) : null);
    const next = withoutClassSlot(current, day, periodNo, classId);
    tx.set(ref, { periods: next.periods, slots: next.slots, updatedAt: serverTimestamp() });
    return next;
  });
}

export async function clearClassRoutineForSection(classId: string): Promise<ClassRoutineDoc> {
  const ref = doc(school(), 'settings', 'classRoutine');
  return await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = normalizeRoutineDoc(snap.exists() ? (snap.data() as Partial<ClassRoutineDoc>) : null);
    const next: ClassRoutineDoc = {
      periods: current.periods,
      slots: current.slots.filter((s) => s.classId !== classId),
    };
    tx.set(ref, { periods: next.periods, slots: next.slots, updatedAt: serverTimestamp() });
    return next;
  });
}

export async function saveWholeClassRoutine(docData: ClassRoutineDoc): Promise<void> {
  const norm = normalizeRoutineDoc(docData);
  await setDoc(
    doc(school(), 'settings', 'classRoutine'),
    { periods: norm.periods, slots: norm.slots, updatedAt: serverTimestamp() },
  );
}
