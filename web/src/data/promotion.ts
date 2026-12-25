/**
 * Moving a class up at the end of the year.
 *
 * When the final exam of a class is published, the merit list decides the
 * roll numbers of the SAME children in the next class: first in merit becomes
 * roll 1, second becomes roll 2, and so on. Class Ten has no next class --
 * its Test is the last exam the school sets -- so those students are archived
 * instead.
 *
 * NOTHING HERE WRITES ANYTHING. It works out a plan: who goes up, to what
 * roll, who stays, who is archived. The screen shows that plan and a person
 * presses the button. Promotion rewrites every child's class and roll number,
 * and that is not a thing to do as a side effect of pressing Publish.
 *
 * What makes it safe to do at all: a result row stores the classId and rollNo
 * the student had WHEN THE MARKS WERE ENTERED. Last year's tabulation is not
 * looked up through the student's current class, so moving them cannot
 * rewrite their history.
 *
 * This file has a twin: android/.../data/Promotion.kt.
 */

/** A student as the promotion screen needs them, with their final result. */
export type Candidate = {
  studentId: string;
  fullName: string;
  rollNo: number;
  /** null when a compulsory subject has no mark yet: they cannot be ranked. */
  gpa: number | null;
  /** Marks obtained across the counted subjects, the tie-break below GPA. */
  total: number | null;
  /** Compulsory subjects failed. Non-empty means the exam was failed. */
  failed: string[];
  /** A mark is still missing somewhere. */
  incomplete: boolean;
  /** Optional Merit list fields used for tie-breaks, display, and filtering. */
  groupName?: string | null;
  letter?: string;
  meritGpa?: number | null;
  meritTotal?: number | null;
  failedCount?: number;
  firstPaper?: number | null;
  meritPosition?: number | null;
  absentFromExam?: boolean;
};

export type Standing = 'PASSED' | 'FAILED' | 'INCOMPLETE';

/**
 * How a candidate stands, in one word.
 *
 * Incomplete is kept apart from failed on purpose. "Nobody has entered the
 * Chemistry mark yet" and "this child failed Chemistry" look the same on a
 * sheet with a blank in it, and they are not the same at all: one is a
 * missing piece of work by the school, the other a result for the child.
 */
export function standing(c: Candidate): Standing {
  if (c.incomplete || c.gpa === null) return 'INCOMPLETE';
  return c.failed.length ? 'FAILED' : 'PASSED';
}

/**
 * The merit order: best first.
 *
 * Passing students sit above non-passing ones; within each tier, order matches
 * the Merit list chain: GPA -> fewer subjects failed -> total marks -> first
 * paper marks -> roll number.
 */
export function meritOrder(candidates: Candidate[]): Candidate[] {
  return [...candidates].sort((a, b) => {
    const sa = standing(a);
    const sb = standing(b);
    // Only a passed result has a place in the merit list; the rest sort to
    // the bottom in a fixed order so the screen is stable.
    if (sa !== sb) {
      const rank = { PASSED: 0, FAILED: 1, INCOMPLETE: 2 };
      return rank[sa] - rank[sb];
    }
    const ga = a.gpa ?? a.meritGpa ?? -1;
    const gb = b.gpa ?? b.meritGpa ?? -1;
    if (gb !== ga) return gb - ga;
    const fa = a.failedCount ?? a.failed.length;
    const fb = b.failedCount ?? b.failed.length;
    if (fa !== fb) return fa - fb;
    const ta = a.meritTotal ?? a.total ?? -1;
    const tb = b.meritTotal ?? b.total ?? -1;
    if (tb !== ta) return tb - ta;
    const pa = a.firstPaper ?? -1;
    const pb = b.firstPaper ?? -1;
    if (pb !== pa) return pb - pa;
    return a.rollNo - b.rollNo;
  });
}

/** What happens to one student when the class moves up. */
export type Move = {
  studentId: string;
  fullName: string;
  fromRoll: number;
  standing: Standing;
  /** Where they are going: the next class, or null when they are archived. */
  toClassId: string | null;
  /** Their new roll, or null when they stay put or are archived. */
  toRoll: number | null;
  /** 'UP' | 'STAYS' | 'ARCHIVED' | 'APPENDED' */
  what: 'UP' | 'STAYS' | 'ARCHIVED' | 'APPENDED';
  /** When ARCHIVED, distinguishes Pending (authority hold) from graduation. */
  archiveStatus?: 'Pending';
};

export type Occupant = { studentId?: string; rollNo: number; fullName: string };

export type Plan = {
  moves: Move[];
  /** Said plainly when the plan cannot be carried out at all. */
  problem: string;
  /** Worth seeing before pressing the button, but not a reason to stop. */
  warnings: string[];
};

export type PlanInput = {
  /** The class being moved up. */
  fromClassId: string;
  /**
   * Where they are going. Null means there is nowhere above this class, so
   * the students leave the school and are archived -- Class Ten, after its
   * Test.
   */
  toClassId: string | null;
  candidates: Candidate[];
  /**
   * Students already sitting in the next class. Unless `appendRemaining` is
   * true, promoting into a non-empty class stops to avoid roll collisions.
   */
  alreadyThere?: Occupant[];
  /**
   * When true, incoming promoted students still receive merit rolls 1..K, and
   * remaining students already in `toClassId` are appended right after them at
   * rolls K+1, K+2, ...
   */
  appendRemaining?: boolean;
  /**
   * Students the person has ticked to take up anyway, by studentId. A failed
   * or incomplete result stays down unless it is ticked.
   */
  takeAnyway?: string[];
  /**
   * Students explicitly held back (kept in the current class), even when they
   * would otherwise move up (e.g. moving without an exam).
   */
  holdBack?: string[];
  /**
   * Students explicitly set to Pending (archived off active registers, fees,
   * and class rosters until the authority decides, keeping all past history).
   */
  setPending?: string[];
};

/**
 * Who goes where, and with what roll number.
 *
 * Only the students who are actually going up are numbered, in merit order,
 * from 1. A student held back keeps the class and roll they have: they are
 * sitting the same year again, in the same seat.
 */
export function promotionPlan(input: PlanInput): Plan {
  const { fromClassId, toClassId, candidates } = input;
  const takeAnyway = new Set(input.takeAnyway ?? []);
  const holdBack = new Set(input.holdBack ?? []);
  const setPending = new Set(input.setPending ?? []);
  const alreadyThere = input.alreadyThere ?? [];
  const warnings: string[] = [];

  if (!fromClassId) {
    return { moves: [], problem: 'No class was chosen to move up.', warnings };
  }
  if (!candidates.length) {
    return { moves: [], problem: 'That class has no students on the roll.', warnings };
  }

  const archiving = toClassId === null;
  const appendRemaining = Boolean(input.appendRemaining);
  if (!archiving && alreadyThere.length && !appendRemaining) {
    return {
      moves: [],
      problem: `The next class already has ${alreadyThere.length} student(s) on `
        + 'its roll, so new roll numbers would collide with theirs. Move or '
        + 'archive them first.',
      warnings,
    };
  }

  const ranked = meritOrder(candidates);
  const going = ranked.filter(
    (c) => !holdBack.has(c.studentId)
      && !setPending.has(c.studentId)
      && (standing(c) === 'PASSED' || takeAnyway.has(c.studentId)),
  );

  const pendingArchived = ranked.filter(
    (c) => !going.includes(c) && setPending.has(c.studentId),
  ).length;
  const held = ranked.length - going.length - pendingArchived;
  if (held) {
    warnings.push(
      `${held} student(s) are staying down: they keep their class and roll `
      + 'number and will sit the year again.',
    );
  }
  if (pendingArchived) {
    warnings.push(
      `${pendingArchived} student(s) are set to Pending (archived off active registers, `
      + 'marks and fee lists while keeping all past records).',
    );
  }
  const unranked = going.filter((c) => standing(c) !== 'PASSED').length;
  if (unranked) {
    warnings.push(
      `${unranked} student(s) are going up without a passing result, so they `
      + 'are placed at the bottom of the merit list.',
    );
  }

  let next = 0;
  const moves: Move[] = ranked.map((c) => {
    const takes = going.includes(c);
    if (!takes) {
      if (setPending.has(c.studentId)) {
        return {
          studentId: c.studentId,
          fullName: c.fullName,
          fromRoll: c.rollNo,
          standing: standing(c),
          toClassId: null,
          toRoll: null,
          what: 'ARCHIVED' as const,
          archiveStatus: 'Pending' as const,
        };
      }
      return {
        studentId: c.studentId,
        fullName: c.fullName,
        fromRoll: c.rollNo,
        standing: standing(c),
        toClassId: fromClassId,
        toRoll: null,
        what: 'STAYS' as const,
      };
    }
    if (archiving) {
      // Nowhere above this class: they have finished with the school, and
      // their roll number goes with them rather than being handed out again.
      return {
        studentId: c.studentId,
        fullName: c.fullName,
        fromRoll: c.rollNo,
        standing: standing(c),
        toClassId: null,
        toRoll: null,
        what: 'ARCHIVED' as const,
      };
    }
    next += 1;
    return {
      studentId: c.studentId,
      fullName: c.fullName,
      fromRoll: c.rollNo,
      standing: standing(c),
      toClassId,
      toRoll: next,
      what: 'UP' as const,
    };
  });

  if (!archiving && appendRemaining && alreadyThere.length) {
    const sortedRemaining = [...alreadyThere]
      .filter((r): r is Occupant & { studentId: string } => Boolean(r.studentId))
      .sort((a, b) => a.rollNo - b.rollNo || a.fullName.localeCompare(b.fullName));
    if (sortedRemaining.length) {
      const startRoll = next + 1;
      for (const r of sortedRemaining) {
        next += 1;
        moves.push({
          studentId: r.studentId,
          fullName: r.fullName,
          fromRoll: r.rollNo,
          standing: 'PASSED',
          toClassId,
          toRoll: next,
          what: 'APPENDED',
        });
      }
      warnings.push(
        `${sortedRemaining.length} remaining student(s) in the destination class `
        + `will be appended after the new students (rolls ${startRoll}–${next}).`,
      );
    }
  }

  return { moves, problem: '', warnings };
}

/**
 * Applies user-entered roll number overrides on promoted (`UP`) or appended
 * (`APPENDED`) moves and checks for invalid or colliding destination rolls.
 *
 * Un-overridden `APPENDED` students automatically shift to start right after
 * the highest `UP` roll so remaining students always follow new students.
 */
export function withCustomRolls(
  moves: readonly Move[],
  overrides: Readonly<Record<string, number | null | undefined>>,
): { moves: Move[]; problem: string } {
  const updated = moves.map((m) => {
    if (m.what !== 'UP') return { ...m };
    const over = overrides[m.studentId];
    return over === undefined ? { ...m } : { ...m, toRoll: over };
  });

  const maxUpRoll = updated.reduce(
    (max, m) => (m.what === 'UP' && m.toRoll !== null && m.toRoll > max ? m.toRoll : max),
    0,
  );
  let nextAppended = maxUpRoll;
  for (const m of updated) {
    if (m.what !== 'APPENDED') continue;
    const over = overrides[m.studentId];
    if (over !== undefined) {
      m.toRoll = over;
    } else {
      nextAppended += 1;
      m.toRoll = nextAppended;
    }
  }

  const seenRoll = new Map<number, string>();
  for (const m of updated) {
    if (m.what !== 'UP' && m.what !== 'APPENDED') continue;
    if (m.toRoll === null || !Number.isInteger(m.toRoll) || m.toRoll < 1) {
      return {
        moves: updated,
        problem: `Enter a valid roll number (1 or higher) for ${m.fullName}.`,
      };
    }
    const prev = seenRoll.get(m.toRoll);
    if (prev) {
      return {
        moves: updated,
        problem: `New roll ${m.toRoll} is assigned to both ${prev} and ${m.fullName}. Make every new roll unique.`,
      };
    }
    seenRoll.set(m.toRoll, m.fullName);
  }

  return { moves: updated, problem: '' };
}

export type PromotionSort = 'new-roll' | 'roll';

/**
 * Orders promotion plan rows either by New roll (promoted students 1..K in
 * Merit list order, appended target-class remaining students K+1.., then stays)
 * or by current roll number.
 */
export function sortMoves(moves: readonly Move[], sortBy: PromotionSort): Move[] {
  if (sortBy === 'roll') {
    return [...moves].sort(
      (a, b) => Number(a.what === 'APPENDED') - Number(b.what === 'APPENDED')
        || a.fromRoll - b.fromRoll,
    );
  }
  const rank = (m: Move) => (m.what === 'STAYS' ? 2 : m.what === 'APPENDED' ? 1 : 0);
  return [...moves].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (a.toRoll !== null && b.toRoll !== null && a.toRoll !== b.toRoll) {
      return a.toRoll - b.toRoll;
    }
    return 0;
  });
}

/**
 * The class above this one, by the number in its name.
 *
 * Read from the number rather than from the order the classes happen to be
 * stored in: "Class 10" sorts before "Class 6" as text, and a school that
 * adds a class later should not have its promotions quietly rewired.
 *
 * Returns null when there is nothing above -- which is the signal to archive.
 */
export function classNumberOf(className: string): number | null {
  const words: Record<string, number> = {
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  };
  const text = className.toLowerCase();
  for (const [word, n] of Object.entries(words)) {
    if (new RegExp(`\\b${word}\\b`).test(text)) return n;
  }
  const digits = text.match(/\d+/);
  return digits ? Number(digits[0]) : null;
}

export function nextClassAbove<T extends { classId: string; className: string; section?: string }>(
  here: T,
  classes: T[],
): T | null {
  const n = classNumberOf(here.className);
  if (n === null) return null;
  const above = classes
    .filter((c) => classNumberOf(c.className) === n + 1)
    // Same section where there is one, so 9-A goes to 10-A rather than 10-B.
    .sort((a, b) => Number((b.section ?? '') === (here.section ?? ''))
      - Number((a.section ?? '') === (here.section ?? '')));
  return above[0] ?? null;
}

/**
 * The class directly below this one, matching section when present.
 * Returns null when there is no lower numbered class.
 */
export function nextClassBelow<T extends { classId: string; className: string; section?: string }>(
  here: { className: string; section?: string },
  classes: T[],
): T | null {
  const n = classNumberOf(here.className);
  if (n === null) return null;
  const below = classes
    .filter((c) => classNumberOf(c.className) === n - 1)
    .sort((a, b) => Number((b.section ?? '') === (here.section ?? ''))
      - Number((a.section ?? '') === (here.section ?? '')));
  return below[0] ?? null;
}

/** Next unused roll number after everyone currently sitting in a class. */
export function nextFreeRoll(students: readonly { rollNo: number }[]): number {
  return students.reduce((max, s) => (s.rollNo > max ? s.rollNo : max), 0) + 1;
}

export type PendingDecision = 'KEEP' | 'PROMOTE' | 'SAME_CLASS';

export type PendingMove = {
  studentId: string;
  fullName: string;
  fromRoll: number;
  action: PendingDecision;
  toClassId: string | null;
  toRoll: number | null;
};

export type PendingPlanInput = {
  fromClassId: string;
  toClassId: string | null;
  pendingStudents: readonly { studentId: string; fullName: string; rollNo: number }[];
  sameClassOccupants?: readonly Occupant[];
  nextClassOccupants?: readonly Occupant[];
  actions?: Readonly<Record<string, PendingDecision>>;
  customRolls?: Readonly<Record<string, number | null | undefined>>;
};

export function pendingResolutionPlan(input: PendingPlanInput): {
  moves: PendingMove[];
  problem: string;
} {
  const {
    fromClassId,
    toClassId,
    pendingStudents,
    sameClassOccupants = [],
    nextClassOccupants = [],
    actions = {},
    customRolls = {},
  } = input;

  const sorted = [...pendingStudents].sort(
    (a, b) => a.rollNo - b.rollNo || a.fullName.localeCompare(b.fullName),
  );

  const sameOccupantByRoll = new Map(sameClassOccupants.map((o) => [o.rollNo, o.fullName]));
  const nextOccupantByRoll = new Map(nextClassOccupants.map((o) => [o.rollNo, o.fullName]));

  const sameReserved = new Set<number>(sameClassOccupants.map((o) => o.rollNo));
  const nextReserved = new Set<number>(nextClassOccupants.map((o) => o.rollNo));
  for (const s of sorted) {
    const act = actions[s.studentId] ?? 'KEEP';
    const over = customRolls[s.studentId];
    if (typeof over === 'number' && Number.isInteger(over) && over >= 1) {
      if (act === 'SAME_CLASS') sameReserved.add(over);
      else if (act === 'PROMOTE') nextReserved.add(over);
    }
  }

  let sameNext = nextFreeRoll(sameClassOccupants);
  let nextNext = nextFreeRoll(nextClassOccupants);
  const takeNextRoll = (start: number, used: Set<number>): number => {
    let n = start;
    while (used.has(n)) n += 1;
    used.add(n);
    return n;
  };

  const moves: PendingMove[] = sorted.map((s) => {
    const action = actions[s.studentId] ?? 'KEEP';
    if (action === 'KEEP') {
      return {
        studentId: s.studentId,
        fullName: s.fullName,
        fromRoll: s.rollNo,
        action,
        toClassId: null,
        toRoll: null,
      };
    }
    const over = customRolls[s.studentId];
    if (action === 'PROMOTE') {
      const roll = over !== undefined ? over : takeNextRoll(nextNext, nextReserved);
      if (over === undefined && roll !== null) nextNext = roll + 1;
      return {
        studentId: s.studentId,
        fullName: s.fullName,
        fromRoll: s.rollNo,
        action,
        toClassId,
        toRoll: roll,
      };
    }
    const roll = over !== undefined ? over : takeNextRoll(sameNext, sameReserved);
    if (over === undefined && roll !== null) sameNext = roll + 1;
    return {
      studentId: s.studentId,
      fullName: s.fullName,
      fromRoll: s.rollNo,
      action,
      toClassId: fromClassId,
      toRoll: roll,
    };
  });

  const seenByClass = new Map<string, Map<number, string>>();
  for (const m of moves) {
    if (m.action === 'KEEP') continue;
    if (m.action === 'PROMOTE' && !m.toClassId) {
      return {
        moves,
        problem: `There is no higher class above this section to promote ${m.fullName} into.`,
      };
    }
    if (!m.toClassId || m.toRoll === null || !Number.isInteger(m.toRoll) || m.toRoll < 1) {
      return {
        moves,
        problem: `Enter a valid roll number (1 or higher) for ${m.fullName}.`,
      };
    }
    const occMap = m.action === 'PROMOTE' ? nextOccupantByRoll : sameOccupantByRoll;
    const activeHolder = occMap.get(m.toRoll);
    if (activeHolder) {
      return {
        moves,
        problem: `Roll ${m.toRoll} is already taken by ${activeHolder}. Choose a different roll for ${m.fullName}.`,
      };
    }
    let classSeen = seenByClass.get(m.toClassId);
    if (!classSeen) {
      classSeen = new Map<number, string>();
      seenByClass.set(m.toClassId, classSeen);
    }
    const prev = classSeen.get(m.toRoll);
    if (prev) {
      return {
        moves,
        problem: `New roll ${m.toRoll} is assigned to both ${prev} and ${m.fullName}. Make every new roll unique.`,
      };
    }
    classSeen.set(m.toRoll, m.fullName);
  }

  return { moves, problem: '' };
}
