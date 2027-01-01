/**
 * Security rules tests — SchoolTrack
 *
 * Run against the emulator, never the real project:
 *   firebase emulators:exec --only firestore "npm run test:rules"
 *
 * These prove the four things the whole model rests on
 * (docs/data-model.md §0 and §2):
 *   1. access comes only from members/{email} or guardians/{email}; signing in
 *      successfully grants nothing by itself
 *   2. a guardian sees their own children and nothing else, and can write
 *      nothing at all
 *   3. an attendance mark must carry its class/roll snapshot or be refused
 *   4. receipts are immutable and their counter only ever moves forward by one
 */
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const SCHOOL = 'matkhola';
let env: RulesTestEnvironment;

const who = (email: string) =>
  env.authenticatedContext(email.replace(/\W/g, ''), { email, email_verified: true });

const admin = () => who('admin@school.test').firestore();
const teacher = () => who('teacher@school.test').firestore();
const classTeacher = () => who('classteacher@school.test').firestore();
const retiredClassTeacher = () => who('retiredct@school.test').firestore();
const unassigned = () => who('newteacher@school.test').firestore();
const accounts = () => who('accounts@school.test').firestore();
const office = () => who('office@school.test').firestore();
const retired = () => who('retired@school.test').firestore();
const parent = () => who('parent@home.test').firestore();
const stranger = () => env.unauthenticatedContext().firestore();
/** Signed in, address confirmed, but nobody has granted them anything. */
const nobody = () => who('hopeful@school.test').firestore();
const nobodyElse = () => who('other@school.test').firestore();

const p = (...parts: string[]) => ['schools', SCHOOL, ...parts].join('/');

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'schooltrack-rules-test',
    firestore: {
      rules: readFileSync('../firebase/firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

afterAll(async () => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = new Date();

    await setDoc(doc(db, 'schools', SCHOOL), { name: 'Matkhola ML High School', active: true });

    const member = (email: string, role: string, extra = {}) =>
      setDoc(doc(db, p('members', email)), {
        email, name: email, role, active: true, deleted: false, updatedAt: now, ...extra,
      });

    await member('admin@school.test', 'ADMIN');
    // Given two papers and nothing else: Class 6 English, both halves.
    await member('teacher@school.test', 'TEACHER', {
      teaches: ['61|ENGLISH_1ST_PAPER', '61|ENGLISH_2ND_PAPER'],
    });
    // A teacher who has been given nothing yet.
    await member('newteacher@school.test', 'TEACHER');
    await member('classteacher@school.test', 'CLASS_TEACHER', {
      teaches: ['63|BANGLA'],
    });
    await member('retiredct@school.test', 'CLASS_TEACHER', { active: false });
    await member('accounts@school.test', 'ACCOUNTS');
    await member('office@school.test', 'OFFICE');
    // left the school: still listed, but must have no access at all
    await member('retired@school.test', 'TEACHER', { active: false });

    await setDoc(doc(db, p('guardians', 'parent@home.test')), {
      email: 'parent@home.test', name: 'A Parent',
      studentIds: ['76'], active: true, updatedAt: now,
    });

    // Sections. The CLASS TEACHER of 61 takes its register; 62 has nobody
    // named, so only an admin can take that one. `marksAttendanceFor()`
    // reads these documents, so a rule test without them proves nothing.
    await setDoc(doc(db, p('classes', '61')), {
      className: 'Class 6', section: 'A', displayName: 'Class 6 - A',
      sortOrder: 1, active: true, classTeacher: 'teacher@school.test', updatedAt: now,
    });
    await setDoc(doc(db, p('classes', '62')), {
      className: 'Class 7', section: 'A', displayName: 'Class 7 - A',
      sortOrder: 2, active: true, classTeacher: '', updatedAt: now,
    });
    await setDoc(doc(db, p('classes', '63')), {
      className: 'Class 8', section: 'A', displayName: 'Class 8 - A',
      sortOrder: 3, active: true, classTeacher: 'classteacher@school.test', updatedAt: now,
    });

    for (const id of ['76', '77']) {
      await setDoc(doc(db, p('students', id)), {
        fullName: `Student ${id}`, rollNo: Number(id), classId: '61',
        className: 'Class 6', section: 'A', status: 'A', updatedAt: now,
      });
    }
    await setDoc(doc(db, p('students', '81')), {
      fullName: 'Student 81', rollNo: 81, classId: '63',
      className: 'Class 8', section: 'A', status: 'A', updatedAt: now,
    });

    // Staff records & photos for self-profile tests (kept separate from
    // staffPhotos/1 so the existing staffPhotos/1 denial test stays valid).
    await setDoc(doc(db, p('staff', '10')), {
      fullName: 'Abdul Karim', fullNameBn: 'আব্দুল করিম',
      email: 'teacher@school.test', staffStatus: 'ACTIVE',
      payScale: '16000-38640', payGrade: '10', increments: 2,
      mobileNo: '01711111111', address: 'Matkhola', updatedAt: now,
    });
    await setDoc(doc(db, p('staff', '11')), {
      fullName: 'Class Teacher Eight', email: 'classteacher@school.test',
      staffStatus: 'ACTIVE', payScale: '22000-53060', payGrade: '9',
      increments: 1, mobileNo: '01722222222', updatedAt: now,
    });
    await setDoc(doc(db, p('staff', '12')), {
      fullName: 'Other Staff', email: 'otherstaff@school.test',
      staffStatus: 'ACTIVE', payScale: '12500-30230', nid: '1234567890',
      bankAccount: '999999', updatedAt: now,
    });
    await setDoc(doc(db, p('staff', '13')), {
      fullName: 'Retired Teacher', email: 'retired@school.test',
      staffStatus: 'LEFT', payScale: '12500-30230', updatedAt: now,
    });
    await setDoc(doc(db, p('staffPhotos', '10')), {
      jpeg: 'data:image/jpeg;base64,AAAA', bytes: 3,
      updatedBy: 'admin@school.test', updatedAt: now,
    });
    await setDoc(doc(db, p('staffPhotos', '11')), {
      jpeg: 'data:image/jpeg;base64,BBBB', bytes: 3,
      updatedBy: 'admin@school.test', updatedAt: now,
    });
    await setDoc(doc(db, p('staffPhotos', '12')), {
      jpeg: 'data:image/jpeg;base64,CCCC', bytes: 3,
      updatedBy: 'admin@school.test', updatedAt: now,
    });

    for (const id of ['76', '77']) {
      await setDoc(doc(db, p('attendanceMarks', `2026-11-15_${id}`)), {
        studentId: id, classId: '61', className: 'Class 6', section: 'A', rollNo: Number(id),
        date: '2026-11-15', status: 'P', markedVia: 'MANUAL',
        markedBy: 'teacher@school.test', markedAt: now,
      });
    }

    await setDoc(doc(db, p('payments', 'RCPT-000001')), {
      receiptNo: 'RCPT-000001', studentId: '76', studentName: 'Student 76',
      totalAmount: 600, method: 'Cash', createdBy: 'accounts@school.test',
      lines: [{ feeHeadId: 'EXAM', headName: 'Exam Fee', periodLabel: 'HALF_YEARLY_EXAM-2026',
                grossAmount: 600, discountAmount: 0, amountPaid: 600 }],
      paymentDate: '2026-08-08', createdAt: now,
    });

    await setDoc(doc(db, p('counters', 'receipts')), { next: 2 });

    await setDoc(doc(db, p('integrations', 'gemini')), {
      geminiApiKey: 'test-key-not-a-real-one', geminiModel: 'gemini-x-flash', updatedAt: now,
    });

    await setDoc(doc(db, p('feeHeads', 'TUITION')), {
      headCode: 'TUITION', headName: 'Tuition fee', frequency: 'MONTHLY',
      active: true, sortOrder: 1, updatedAt: now,
    });

    await setDoc(doc(db, p('feeStructure', 'TUITION_Class 6_2026')), {
      feeHeadId: 'TUITION', className: 'Class 6', sessionYear: '2026',
      amount: 300, updatedAt: now,
    });

    await setDoc(doc(db, p('discounts', 'DISC-81')), {
      studentId: '81', feeHeadId: 'TUITION', amount: 100, updatedAt: now,
    });

    // A section with nothing pointing at it, for the removal rule.
    await setDoc(doc(db, p('classes', '62')), {
      className: 'Class 7', section: 'A', displayName: 'Class 7 - A',
      sortOrder: 2, active: true, updatedAt: now,
    });

    await setDoc(doc(db, p('holidays', '2026-12-16')), {
      date: '2026-12-16', name: 'Victory Day', source: 'SCHOOL', updatedAt: now,
    });

    // A course on the public page, so the signup rule's exists() has
    // something real to find -- and so a test for a course that is NOT
    // there means something.
    await setDoc(doc(db, p('publicCourses', 'grammar')), {
      title: 'English Grammar', titleBn: '', level: 'Grade 8 to 12',
      duration: '4 months', summary: '', topics: ['Tenses'], fee: '',
      order: 1, open: true, updatedAt: now,
    });

    await setDoc(doc(db, p('exams', 'HALF_YEARLY-2026')), {
      examName: 'Half Yearly', examYear: 2026, published: false, updatedAt: now,
    });

    await setDoc(doc(db, p('settings', 'rooms')), {
      rooms: [{ roomId: 'ROOM_101', roomName: 'Room 101', capacity: 30, columns: 2 }],
      updatedAt: now,
    });
  });
});

// ---------------------------------------------------------------------------

describe('signed out', () => {
  it('reads nothing', async () => {
    await assertFails(getDoc(doc(stranger(), p('students', '76'))));
  });
  it('writes nothing', async () => {
    await assertFails(setDoc(doc(stranger(), p('students', '76')), { fullName: 'x' }));
  });
});

describe('who may mark attendance', () => {
  it('TEACHER can mark', async () => {
    await assertSucceeds(
      setDoc(doc(teacher(), p('attendanceMarks', '2026-11-16_76')), {
        studentId: '76', classId: '61', rollNo: 76, date: '2026-11-16',
        status: 'P', markedVia: 'SCAN',
        markedBy: 'teacher@school.test', markedAt: serverTimestamp(),
      }),
    );
  });

  it('ACCOUNTS cannot mark', async () => {
    await assertFails(
      setDoc(doc(accounts(), p('attendanceMarks', '2026-11-16_76')), {
        studentId: '76', classId: '61', rollNo: 76, date: '2026-11-16',
        status: 'P', markedVia: 'MANUAL',
        markedBy: 'accounts@school.test', markedAt: serverTimestamp(),
      }),
    );
  });

  it('a member whose access was switched off cannot mark', async () => {
    await assertFails(
      setDoc(doc(retired(), p('attendanceMarks', '2026-11-16_76')), {
        studentId: '76', classId: '61', rollNo: 76, date: '2026-11-16',
        status: 'P', markedVia: 'MANUAL',
        markedBy: 'retired@school.test', markedAt: serverTimestamp(),
      }),
    );
  });
});

/**
 * The register belongs to the section's CLASS TEACHER -- whoever takes its
 * first period. web/src/data/classteacher.ts and the Kotlin ClassTeacher.kt
 * say the same thing for the screens; THIS is the one that is enforced.
 *
 * In the seed: 61's class teacher is teacher@school.test, and 62 has nobody.
 */
describe('a register belongs to its class teacher', () => {
  const at = (who: () => ReturnType<typeof teacher>, classId: string, email: string) =>
    setDoc(doc(who(), p('attendanceMarks', '2026-11-16_76')), {
      studentId: '76', classId, rollNo: 76, date: '2026-11-16',
      status: 'P', markedVia: 'MANUAL', markedBy: email, markedAt: serverTimestamp(),
    });

  it('the class teacher may mark their own section', async () => {
    await assertSucceeds(at(teacher, '61', 'teacher@school.test'));
  });

  it('a teacher may NOT mark a section that is not theirs', async () => {
    // 62's register is nobody's, and it is certainly not this teacher's.
    await assertFails(at(teacher, '62', 'teacher@school.test'));
  });

  it('a teacher who is nobody’s class teacher may mark nothing', async () => {
    // The safe way round: a new account starts with no reach, not all of it.
    await assertFails(at(unassigned, '61', 'newteacher@school.test'));
    await assertFails(at(unassigned, '62', 'newteacher@school.test'));
  });

  it('an ADMIN may mark any section, named or not', async () => {
    // Somebody has to be able to take the register on a day the class
    // teacher is away.
    await assertSucceeds(at(admin, '61', 'admin@school.test'));
    await assertSucceeds(at(admin, '62', 'admin@school.test'));
  });

  it('nobody may mark a section that does not exist', async () => {
    await assertFails(at(teacher, 'no-such-class', 'teacher@school.test'));
  });

  it('a teacher cannot make themselves a class teacher', async () => {
    // The name lives on the class document, which only an ADMIN may write.
    await assertFails(
      setDoc(doc(teacher(), p('classes', '62')), {
        className: 'Class 7', section: 'A', displayName: 'Class 7 - A',
        sortOrder: 2, active: true, classTeacher: 'teacher@school.test',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('an ADMIN may name a class teacher', async () => {
    await assertSucceeds(
      setDoc(doc(admin(), p('classes', '62')), {
        className: 'Class 7', section: 'A', displayName: 'Class 7 - A',
        sortOrder: 2, active: true, classTeacher: 'teacher@school.test',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('being named on a section does not let ACCOUNTS mark it', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), p('classes', '62')), {
        className: 'Class 7', section: 'A', displayName: 'Class 7 - A',
        sortOrder: 2, active: true, classTeacher: 'accounts@school.test',
        updatedAt: new Date(),
      });
    });
    await assertFails(at(accounts, '62', 'accounts@school.test'));
  });
});

describe('attendance writes must carry the snapshot (§4)', () => {
  const mark = (extra: Record<string, unknown>) => ({
    studentId: '76', classId: '61', rollNo: 76, date: '2026-11-16',
    status: 'P', markedVia: 'SCAN',
    markedBy: 'teacher@school.test', markedAt: serverTimestamp(),
    ...extra,
  });

  const write = (data: Record<string, unknown>) =>
    setDoc(doc(teacher(), p('attendanceMarks', '2026-11-16_76')), data);

  it('rejects a mark with no classId', async () => {
    const { classId, ...noClass } = mark({});
    await assertFails(write(noClass));
  });

  it('rejects a mark with no rollNo', async () => {
    const { rollNo, ...noRoll } = mark({});
    await assertFails(write(noRoll));
  });

  it('rejects an invalid status', async () => {
    await assertFails(write(mark({ status: 'X' })));
  });

  it('rejects a mark attributed to someone else', async () => {
    await assertFails(write(mark({ markedBy: 'admin@school.test' })));
  });

  it('rejects a back-dated markedAt', async () => {
    await assertFails(write(mark({ markedAt: new Date('2020-01-01') })));
  });

  it('rejects a mark whose id does not match date_studentId', async () => {
    // the document id IS the uniqueness: one mark per student per day
    await assertFails(
      setDoc(doc(teacher(), p('attendanceMarks', '2026-11-16_77')), mark({})),
    );
    await assertFails(
      setDoc(doc(teacher(), p('attendanceMarks', 'nonsense')), mark({})),
    );
  });
});

describe('guardians (§2)', () => {
  it('reads their own child', async () => {
    await assertSucceeds(getDoc(doc(parent(), p('students', '76'))));
  });

  it('cannot read another child', async () => {
    await assertFails(getDoc(doc(parent(), p('students', '77'))));
  });

  it('reads their own child\'s attendance', async () => {
    await assertSucceeds(
      getDoc(doc(parent(), p('attendanceMarks', '2026-11-15_76'))),
    );
  });

  it('cannot widen their own access', async () => {
    await assertFails(
      updateDoc(doc(parent(), p('guardians', 'parent@home.test')), {
        studentIds: ['76', '77'], updatedAt: serverTimestamp(),
      }),
    );
  });

  it('cannot write attendance', async () => {
    await assertFails(
      setDoc(doc(parent(), p('attendanceMarks', '2026-11-16_76')), {
        studentId: '76', classId: '61', rollNo: 76, date: '2026-11-16',
        status: 'P', markedVia: 'MANUAL',
        markedBy: 'parent@home.test', markedAt: serverTimestamp(),
      }),
    );
  });

  it('cannot read payroll', async () => {
    await assertFails(getDoc(doc(parent(), p('salaryPayments', 'x'))));
  });

  it("reads their own child's receipt", async () => {
    await assertSucceeds(getDoc(doc(parent(), p('payments', 'RCPT-000001'))));
  });

  // The fees report has to say what is OUTSTANDING, and a balance cannot be
  // worked out without the rate card. A school publishes its fees anyway.
  it('reads the rate card, so the fees report can show a balance', async () => {
    await assertSucceeds(getDoc(doc(parent(), p('feeHeads', 'TUITION'))));
    await assertSucceeds(getDoc(doc(parent(), p('feeStructure', 'TUITION_Class 6_2026'))));
    await assertSucceeds(getDocs(collection(parent(), p('feeHeads'))));
  });

  it('cannot change the rate card', async () => {
    await assertFails(
      setDoc(doc(parent(), p('feeStructure', 'TUITION_Class 6_2026')), {
        feeHeadId: 'TUITION', className: 'Class 6', sessionYear: '2026',
        amount: 1, updatedAt: serverTimestamp(),
      }),
    );
  });

  it('still cannot read the per-student discounts', async () => {
    await assertFails(getDoc(doc(parent(), p('discounts', 'x'))));
  });

  // The UI also hides other children, but that is courtesy. These are the
  // checks that actually stop a determined parent with a URL bar.
  it('may query the attendance of their OWN child', async () => {
    await assertSucceeds(getDocs(query(
      collection(parent(), p('attendanceMarks')),
      where('studentId', '==', '76'),
    )));
  });

  it('cannot query the attendance of another child', async () => {
    await assertFails(getDocs(query(
      collection(parent(), p('attendanceMarks')),
      where('studentId', '==', '77'),
    )));
  });

  it('cannot query the whole register', async () => {
    await assertFails(getDocs(collection(parent(), p('attendanceMarks'))));
  });

  it('cannot list all students', async () => {
    await assertFails(getDocs(collection(parent(), p('students'))));
  });
});

describe('role boundaries', () => {
  // Widening the rate card to guardians must not widen it to teachers: money
  // is not a teacher's business here, and that was true before guardians were.
  it('a TEACHER still cannot read the rate card', async () => {
    await assertFails(getDoc(doc(teacher(), p('feeHeads', 'TUITION'))));
    await assertFails(getDoc(doc(teacher(), p('feeStructure', 'TUITION_Class 6_2026'))));
  });

  it('a TEACHER cannot read payments', async () => {
    await assertFails(getDoc(doc(teacher(), p('payments', 'RCPT-000001'))));
  });

  // The student list offers Paid and Due columns, and they are fetched from
  // /payments. OFFICE may read the rate card but NOT a receipt, so the list
  // must not offer those columns to an OFFICE user: it would only earn a
  // refusal where the rest of the page worked.
  it('an OFFICE user reads the rate card but not a payment', async () => {
    await assertSucceeds(getDoc(doc(office(), p('feeHeads', 'TUITION'))));
    await assertSucceeds(getDoc(doc(office(), p('feeStructure', 'TUITION_Class 6_2026'))));
    await assertFails(getDoc(doc(office(), p('payments', 'RCPT-000001'))));
  });

  // ---- the Gemini key -------------------------------------------------
  //
  // An API key is worth money to whoever holds it, and this one sits in the
  // database because the app has no server to hide it behind. So the rules
  // are the whole of its protection, and these cases are the whole of the
  // proof that it works.

  it('a guardian cannot read the API key', async () => {
    // The reason it is not a document under settings/: parents read settings,
    // and rules are a union, so nothing inside that collection can be hidden
    // from them afterwards.
    await assertFails(getDoc(doc(parent(), p('integrations', 'gemini'))));
    await assertSucceeds(getDoc(doc(parent(), p('settings', 'school'))));
  });

  it('signed out, the API key is unreachable', async () => {
    await assertFails(getDoc(doc(stranger(), p('integrations', 'gemini'))));
  });

  it('a TEACHER reads the API key, because a teacher scans the sheets', async () => {
    await assertSucceeds(getDoc(doc(teacher(), p('integrations', 'gemini'))));
  });

  it('ACCOUNTS and OFFICE cannot read the API key', async () => {
    // Neither of them ever enters a mark, so neither needs it.
    await assertFails(getDoc(doc(accounts(), p('integrations', 'gemini'))));
    await assertFails(getDoc(doc(office(), p('integrations', 'gemini'))));
  });

  it('only an ADMIN may set the API key', async () => {
    // serverTimestamp(), because stamped() wants updatedAt == request.time.
    await assertFails(
      setDoc(doc(teacher(), p('integrations', 'gemini')), {
        geminiApiKey: 'teacher-should-not', updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin(), p('integrations', 'gemini')), {
        geminiApiKey: 'admin-may', updatedAt: serverTimestamp(),
      }),
    );
  });

  // ---- student photographs -------------------------------------------
  //
  // A photo is a data URL inside a document, so the rules carry a size guard
  // as well as a role check: a document that grew past 1 MiB would refuse to
  // load at all, and the record would be unreachable rather than merely ugly.

  const photo = (bytes: number) =>
    'data:image/jpeg;base64,' + 'A'.repeat(bytes);

  it('the office may set a student photo', async () => {
    await assertSucceeds(
      setDoc(doc(office(), p('studentPhotos', '76')), {
        jpeg: photo(1000), bytes: 750, updatedBy: 'office@school.test', updatedAt: new Date(),
      }),
    );
  });

  it('a TEACHER may read a photo but not change one', async () => {
    await assertSucceeds(getDoc(doc(teacher(), p('studentPhotos', '76'))));
    await assertFails(
      setDoc(doc(teacher(), p('studentPhotos', '76')), {
        jpeg: photo(1000), updatedBy: 'teacher@school.test', updatedAt: new Date(),
      }),
    );
  });

  it("a parent reads their own child's photo and nobody else's", async () => {
    await assertSucceeds(getDoc(doc(parent(), p('studentPhotos', '76'))));
    await assertFails(getDoc(doc(parent(), p('studentPhotos', '77'))));
  });

  it('refuses a photo big enough to threaten the document limit', async () => {
    await assertFails(
      setDoc(doc(admin(), p('studentPhotos', '76')), {
        jpeg: photo(200_001), updatedBy: 'admin@school.test', updatedAt: new Date(),
      }),
    );
  });

  it('refuses something that is not a JPEG data URL', async () => {
    await assertFails(
      setDoc(doc(admin(), p('studentPhotos', '76')), {
        jpeg: 'https://example.test/photo.jpg',
        updatedBy: 'admin@school.test', updatedAt: new Date(),
      }),
    );
  });

  it('lets the office take a photo off again', async () => {
    await assertSucceeds(deleteDoc(doc(office(), p('studentPhotos', '76'))));
  });

  // A STAFF photograph is not a student's. It follows the staff register --
  // the head writes it, the head and the money-and-paper roles read it -- and
  // the difference from studentPhotos above is the whole point of these tests.

  it('an ADMIN may set a staff photo', async () => {
    await assertSucceeds(
      setDoc(doc(admin(), p('staffPhotos', '1')), {
        jpeg: photo(1000), bytes: 750, updatedBy: 'admin@school.test', updatedAt: new Date(),
      }),
    );
  });

  it('the office and accounts may READ a staff photo but not change one', async () => {
    await assertSucceeds(getDoc(doc(office(), p('staffPhotos', '1'))));
    await assertSucceeds(getDoc(doc(accounts(), p('staffPhotos', '1'))));
    // the office MAY set a student's -- it makes the student cards -- but the
    // staff register is the head's own book
    await assertFails(
      setDoc(doc(office(), p('staffPhotos', '1')), {
        jpeg: photo(1000), updatedBy: 'office@school.test', updatedAt: new Date(),
      }),
    );
    await assertFails(
      setDoc(doc(accounts(), p('staffPhotos', '1')), {
        jpeg: photo(1000), updatedBy: 'accounts@school.test', updatedAt: new Date(),
      }),
    );
  });

  it('a TEACHER may not even read a staff photo', async () => {
    // unlike a student's, which any member of staff may see
    await assertFails(getDoc(doc(teacher(), p('staffPhotos', '1'))));
  });

  it('a parent may not read a staff photo', async () => {
    await assertFails(getDoc(doc(parent(), p('staffPhotos', '1'))));
  });

  it('refuses a staff photo big enough to threaten the document limit', async () => {
    await assertFails(
      setDoc(doc(admin(), p('staffPhotos', '1')), {
        jpeg: photo(200_001), updatedBy: 'admin@school.test', updatedAt: new Date(),
      }),
    );
  });

  it('refuses a staff photo that is not a JPEG data URL', async () => {
    await assertFails(
      setDoc(doc(admin(), p('staffPhotos', '1')), {
        jpeg: 'https://example.test/photo.jpg',
        updatedBy: 'admin@school.test', updatedAt: new Date(),
      }),
    );
  });

  it('lets the ADMIN take a staff photo off again, but not the office', async () => {
    await assertFails(deleteDoc(doc(office(), p('staffPhotos', '1'))));
    await assertSucceeds(deleteDoc(doc(admin(), p('staffPhotos', '1'))));
  });

  it('a TEACHER cannot create a payment', async () => {
    await assertFails(
      setDoc(doc(teacher(), p('payments', 'RCPT-000002')), {
        receiptNo: 'RCPT-000002', studentId: '76', totalAmount: 100,
        lines: [{ feeHeadId: 'TUITION', amountPaid: 100 }],
        createdBy: 'teacher@school.test',
      }),
    );
  });

  it('ACCOUNTS can create a payment', async () => {
    await assertSucceeds(
      setDoc(doc(accounts(), p('payments', 'RCPT-000002')), {
        receiptNo: 'RCPT-000002', studentId: '76', totalAmount: 100,
        lines: [{ feeHeadId: 'TUITION', amountPaid: 100 }],
        createdBy: 'accounts@school.test',
      }),
    );
  });

  it('only ADMIN reads payroll', async () => {
    await assertFails(getDoc(doc(accounts(), p('salaryPayments', 'x'))));
    await assertSucceeds(getDoc(doc(admin(), p('salaryPayments', 'x'))));
  });

  it('a member who has left has no access', async () => {
    await assertFails(getDoc(doc(retired(), p('students', '76'))));
  });

  it('only ADMIN may grant access', async () => {
    await assertFails(
      setDoc(doc(teacher(), p('members', 'new@school.test')), {
        email: 'new@school.test', role: 'ADMIN', active: true,
        deleted: false, updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin(), p('members', 'new@school.test')), {
        email: 'new@school.test', role: 'TEACHER', active: true,
        deleted: false, updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('receipts and counters (§5)', () => {
  it('a receipt cannot be edited, even by ADMIN', async () => {
    await assertFails(
      updateDoc(doc(admin(), p('payments', 'RCPT-000001')), { totalAmount: 1 }),
    );
  });

  it('TEACHER and OFFICE cannot delete a receipt, while ADMIN and ACCOUNTS can', async () => {
    await assertFails(deleteDoc(doc(teacher(), p('payments', 'RCPT-000001'))));
    await assertFails(deleteDoc(doc(office(), p('payments', 'RCPT-000001'))));

    const sampleLine = {
      feeHeadId: 'TUITION',
      headName: 'Tuition Fee',
      sessionYear: '2026',
      periodLabel: 'JAN-2026',
      grossAmount: 300,
      discountAmount: 0,
      amountPaid: 300,
    };
    await assertSucceeds(
      setDoc(doc(accounts(), p('payments', 'RCPT-000098')), {
        receiptNo: 'RCPT-000098',
        studentId: '76',
        studentName: 'Student 76',
        totalAmount: 300,
        method: 'Cash',
        paymentDate: '2026-12-16',
        status: 'PAID',
        lines: [sampleLine],
        createdBy: 'accounts@school.test',
      }),
    );
    await assertSucceeds(deleteDoc(doc(accounts(), p('payments', 'RCPT-000098'))));
    await assertSucceeds(deleteDoc(doc(admin(), p('payments', 'RCPT-000001'))));
  });

  it('an UNPAID challan can be settled to PAID once by ACCOUNTS, then locked against edits', async () => {
    await assertSucceeds(
      setDoc(doc(accounts(), p('payments', 'RCPT-000097')), {
        receiptNo: 'RCPT-000097',
        studentId: '76',
        studentName: 'Student 76',
        totalAmount: 0,
        billedTotal: 500,
        method: 'Bank',
        paymentDate: '2026-12-15',
        status: 'UNPAID',
        lines: [
          {
            feeHeadId: 'EXAM',
            headName: 'Exam Fee',
            sessionYear: '2026',
            periodLabel: 'HALF-2026',
            grossAmount: 500,
            discountAmount: 0,
            amountPaid: 0,
            billedAmount: 500,
            pendingDiscount: 0,
          },
        ],
        createdBy: 'accounts@school.test',
      }),
    );

    await assertFails(
      updateDoc(doc(teacher(), p('payments', 'RCPT-000097')), {
        status: 'PAID',
        totalAmount: 500,
      }),
    );

    await assertSucceeds(
      updateDoc(doc(accounts(), p('payments', 'RCPT-000097')), {
        status: 'PAID',
        totalAmount: 500,
        method: 'Cash',
        paymentDate: '2026-12-16',
        remarks: 'Paid at counter',
        paidBy: 'accounts@school.test',
        paidAt: serverTimestamp(),
        lines: [
          {
            feeHeadId: 'EXAM',
            headName: 'Exam Fee',
            sessionYear: '2026',
            periodLabel: 'HALF-2026',
            grossAmount: 500,
            discountAmount: 0,
            amountPaid: 500,
          },
        ],
      }),
    );

    // Once PAID, no further edits are allowed even by ADMIN.
    await assertFails(
      updateDoc(doc(admin(), p('payments', 'RCPT-000097')), { totalAmount: 1 }),
    );
  });

  it('the counter moves forward by exactly one', async () => {
    await assertSucceeds(setDoc(doc(accounts(), p('counters', 'receipts')), { next: 3 }));
  });

  it('the counter cannot jump', async () => {
    await assertFails(setDoc(doc(accounts(), p('counters', 'receipts')), { next: 9 }));
  });

  it('the counter cannot go backwards', async () => {
    await assertFails(setDoc(doc(accounts(), p('counters', 'receipts')), { next: 1 }));
  });
});

describe('the calendar and exam operations', () => {
  it('a TEACHER reads holidays — the monthly sheet cannot be drawn without them', async () => {
    await assertSucceeds(getDoc(doc(teacher(), p('holidays', '2026-12-16'))));
  });

  it('only ADMIN may add a holiday', async () => {
    await assertFails(
      setDoc(doc(teacher(), p('holidays', '2026-02-21')), {
        date: '2026-02-21', name: 'Language Day', updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin(), p('holidays', '2026-02-21')), {
        date: '2026-02-21', name: 'Language Day', updatedAt: serverTimestamp(),
      }),
    );
  });

  it('a holiday must be stamped', async () => {
    await assertFails(
      setDoc(doc(admin(), p('holidays', '2026-02-21')), {
        date: '2026-02-21', name: 'Language Day',
      }),
    );
  });

  // Delete is deliberately outside stamped(), because a delete carries no
  // request.resource to stamp.
  it('ADMIN may delete a holiday, and a TEACHER may not', async () => {
    await assertFails(deleteDoc(doc(teacher(), p('holidays', '2026-12-16'))));
    await assertSucceeds(deleteDoc(doc(admin(), p('holidays', '2026-12-16'))));
  });

  // Removing a class is for mistakes — a section typed twice, a trial nobody
  // used. The APP refuses to remove one that still has students, marks or
  // attendance; the rules cannot, because counting them would be several
  // queries inside one evaluation. So this test pins what the rules DO
  // promise, which is narrower than it looks: only an ADMIN, never a teacher
  // or the office.
  it('ADMIN may delete a class; TEACHER and OFFICE may not', async () => {
    await assertFails(deleteDoc(doc(teacher(), p('classes', '62'))));
    await assertFails(deleteDoc(doc(office(), p('classes', '62'))));
    await assertSucceeds(deleteDoc(doc(admin(), p('classes', '62'))));
  });

  // ---------------------------------------------------------------------
  // Emptying the school.
  //
  // Deletes are opened only while settings/reset says armed and is less than
  // fifteen minutes old. These tests are the whole safety story, so they pin
  // both halves: that it works armed, and that it does NOT work otherwise.

  const arm = async (minutesAgo = 0) => {
    await env.withSecurityRulesDisabled(async (c) => {
      await setDoc(doc(c.firestore(), p('settings', 'reset')), {
        armed: true,
        armedAt: new Date(Date.now() - minutesAgo * 60_000),
        updatedAt: new Date(),
      });
    });
  };
  const disarm = async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      await deleteDoc(doc(c.firestore(), p('settings', 'reset')));
    });
  };

  it('a student record CANNOT be deleted when no reset is armed', async () => {
    await disarm();
    await assertFails(deleteDoc(doc(admin(), p('students', '77'))));
  });

  it('a student record CAN be deleted while a reset is armed — and only then', async () => {
    await arm();
    await assertSucceeds(deleteDoc(doc(admin(), p('students', '77'))));
    await disarm();
  });

  it('an armed reset goes stale after fifteen minutes', async () => {
    await arm(20);
    await assertFails(deleteDoc(doc(admin(), p('students', '76'))));
    await disarm();
  });

  it('arming does not let a TEACHER or the OFFICE delete', async () => {
    await arm();
    await assertFails(deleteDoc(doc(teacher(), p('results', 'HALF_YEARLY-2026__76__BANGLA'))));
    await assertFails(deleteDoc(doc(office(), p('students', '76'))));
    await disarm();
  });

  it('only ADMIN may arm a reset', async () => {
    await assertFails(
      setDoc(doc(teacher(), p('settings', 'reset')),
        { armed: true, armedAt: new Date(), updatedAt: serverTimestamp() }),
    );
    await assertSucceeds(
      setDoc(doc(admin(), p('settings', 'reset')),
        { armed: true, armedAt: new Date(), updatedAt: serverTimestamp() }),
    );
    await disarm();
  });

  it('an armed reset clears the records, not the way back in', async () => {
    await arm();
    // members is what grants access at all: deleting it would lock the
    // school out of its own app with no way back except a service account.
    await assertFails(deleteDoc(doc(admin(), p('members', 'admin@school.test'))));
    await assertSucceeds(deleteDoc(doc(admin(), p('students', '76'))));
    await disarm();
  });

  it('only ADMIN may set the routine, which lives on the exam', async () => {
    const routine = [{
      classId: '61', subjectId: 'BANGLA', subjectName: 'Bangla',
      date: '2026-12-01', startTime: '10:00', endTime: '13:00',
    }];
    await assertFails(
      setDoc(doc(teacher(), p('exams', 'HALF_YEARLY-2026')),
        { routine, updatedAt: serverTimestamp() }, { merge: true }),
    );
    await assertSucceeds(
      setDoc(doc(admin(), p('exams', 'HALF_YEARLY-2026')),
        { routine, updatedAt: serverTimestamp() }, { merge: true }),
    );
  });

  it('a TEACHER reads the rooms for the seat plan but cannot change them', async () => {
    await assertSucceeds(getDoc(doc(teacher(), p('settings', 'rooms'))));
    await assertFails(
      setDoc(doc(teacher(), p('settings', 'rooms')),
        { rooms: [], updatedAt: serverTimestamp() }, { merge: true }),
    );
  });
});

describe('the public noticeboard', () => {
  // Written with the rules disabled, the way the real admin screen would
  // have left them.
  const seed = async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = new Date();
      await setDoc(doc(db, p('publicInfo', 'school')),
        { schoolName: 'Matkhola ML High School', updatedAt: now });
      await setDoc(doc(db, p('publicNotices', 'n1')),
        { title: 'School reopens', body: 'On Sunday.', date: '2026-12-07', pinned: true, updatedAt: now });
      await setDoc(doc(db, p('publicEvents', 'e1')),
        { title: 'Sports day', date: '2026-12-20', updatedAt: now });
      await setDoc(doc(db, p('publicExams', 'ANNUAL-2026')),
        { examName: 'Annual Exam', examYear: '2026', routineShared: true,
          resultsShared: true, published: true, updatedAt: now });
      await setDoc(doc(db, p('publicResults', 'tokenaaa')),
        { examId: 'ANNUAL-2026', fullName: 'Samia Putul', rollNo: 1, updatedAt: now });
      await setDoc(doc(db, p('publicResults', 'tokenbbb')),
        { examId: 'ANNUAL-2026', fullName: 'Afroza Akter', rollNo: 2, updatedAt: now });
    });
  };

  it('lets someone with NO ACCOUNT read the notices, events, card and routine', async () => {
    await seed();
    await assertSucceeds(getDoc(doc(stranger(), p('publicInfo', 'school'))));
    await assertSucceeds(getDoc(doc(stranger(), p('publicNotices', 'n1'))));
    await assertSucceeds(getDoc(doc(stranger(), p('publicEvents', 'e1'))));
    await assertSucceeds(getDoc(doc(stranger(), p('publicExams', 'ANNUAL-2026'))));
    // and may list them: a noticeboard you cannot read as a whole is no use
    await assertSucceeds(getDocs(collection(stranger(), p('publicNotices'))));
    await assertSucceeds(getDocs(collection(stranger(), p('publicEvents'))));
    await assertSucceeds(getDocs(collection(stranger(), p('publicExams'))));
  });

  /** Flip the public exam's own flags, as the admin screens would. */
  const setExam = async (fields: Record<string, unknown>) => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), p('publicExams', 'ANNUAL-2026')),
        { ...fields, updatedAt: new Date() }, { merge: true });
    });
  };

  it('GETS one result by its address, with no account', async () => {
    await seed();
    await assertSucceeds(getDoc(doc(stranger(), p('publicResults', 'tokenaaa'))));
  });

  it('REFUSES the slip once the exam is UNPUBLISHED', async () => {
    // The school pressed Unpublish and believes the result is gone. Hiding
    // it from the dropdown would leave anyone already holding this address
    // reading it; the rule is what makes "gone" true.
    await seed();
    await setExam({ published: false });
    await assertFails(getDoc(doc(stranger(), p('publicResults', 'tokenaaa'))));
    await assertFails(getDoc(doc(stranger(), p('publicResults', 'tokenbbb'))));
  });

  it('lets the slip BACK when the exam is published again', async () => {
    await seed();
    await setExam({ published: false });
    await setExam({ published: true });
    await assertSucceeds(getDoc(doc(stranger(), p('publicResults', 'tokenaaa'))));
  });

  it('REFUSES the slip once the results are taken down', async () => {
    await seed();
    await setExam({ resultsShared: false });
    await assertFails(getDoc(doc(stranger(), p('publicResults', 'tokenaaa'))));
  });

  it('REFUSES a slip whose exam was never put on the public page at all', async () => {
    await seed();
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), p('publicResults', 'tokenccc')),
        { examId: 'NO-SUCH-EXAM', fullName: 'Sohan', rollNo: 3, updatedAt: new Date() });
    });
    await assertFails(getDoc(doc(stranger(), p('publicResults', 'tokenccc'))));
  });

  it('still lets the ADMIN list an UNPUBLISHED exam, or it could never be withdrawn', async () => {
    // The slips outlive the flag: taking them down needs to find them, and
    // the only way to find them is to list by examId.
    await seed();
    await setExam({ published: false });
    await assertSucceeds(
      getDocs(query(collection(admin(), p('publicResults')), where('examId', '==', 'ANNUAL-2026'))),
    );
  });

  it('REFUSES TO LIST the results — the whole school is not one query away', async () => {
    // This is the rule the feature rests on. `allow read` instead of
    // `allow get` would make every line above pass and this one fail, and
    // 128 children's marks would be a single request.
    await seed();
    await assertFails(getDocs(collection(stranger(), p('publicResults'))));
    await assertFails(
      getDocs(query(collection(stranger(), p('publicResults')), where('rollNo', '==', 1))),
    );
  });

  it('will not let a TEACHER or a GUARDIAN list them either', async () => {
    await seed();
    await assertFails(getDocs(collection(teacher(), p('publicResults'))));
    await assertFails(getDocs(collection(parent(), p('publicResults'))));
  });

  it('lets the ADMIN list them, which is how a result is taken back down', async () => {
    await seed();
    await assertSucceeds(
      getDocs(query(collection(admin(), p('publicResults')), where('examId', '==', 'ANNUAL-2026'))),
    );
  });

  it('is READ-ONLY to everyone but the ADMIN', async () => {
    await seed();
    const notice = { title: 'Holiday tomorrow', date: '2026-12-05', updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(stranger(), p('publicNotices', 'n2')), notice));
    await assertFails(setDoc(doc(parent(), p('publicNotices', 'n2')), notice));
    await assertFails(setDoc(doc(teacher(), p('publicNotices', 'n2')), notice));
    await assertFails(setDoc(doc(office(), p('publicNotices', 'n2')), notice));
    await assertSucceeds(setDoc(doc(admin(), p('publicNotices', 'n2')), notice));
  });

  it('will not let a stranger plant or remove a result', async () => {
    await seed();
    await assertFails(
      setDoc(doc(stranger(), p('publicResults', 'tokenccc')),
        { examId: 'ANNUAL-2026', fullName: 'Nobody', updatedAt: serverTimestamp() }),
    );
    await assertFails(deleteDoc(doc(stranger(), p('publicResults', 'tokenaaa'))));
    await assertFails(deleteDoc(doc(teacher(), p('publicResults', 'tokenaaa'))));
    await assertSucceeds(deleteDoc(doc(admin(), p('publicResults', 'tokenaaa'))));
  });

  it('still stamps what the ADMIN writes, like everything else here', async () => {
    await assertFails(
      setDoc(doc(admin(), p('publicNotices', 'n3')), { title: 'No stamp', date: '2026-12-05' }),
    );
  });

  // ---- the carousel ------------------------------------------------------
  //
  // An open-to-the-world collection that carries an image is the one place
  // somebody could try to park bytes, so it is checked the way the staff and
  // student photographs are.

  const slide = (over?: Partial<Record<string, unknown>>) => ({
    jpeg: 'data:image/jpeg;base64,abcdef',
    caption: 'The school field',
    order: 1,
    updatedAt: serverTimestamp(),
    ...over,
  });

  it('lets anybody at all read a carousel slide — that is the point of it', async () => {
    await seed();
    await assertSucceeds(setDoc(doc(admin(), p('publicSlides', 's1')), slide()));
    await assertSucceeds(getDoc(doc(stranger(), p('publicSlides', 's1'))));
    await assertSucceeds(getDocs(collection(stranger(), p('publicSlides'))));
  });

  it('lets only the ADMIN put a picture up or take one down', async () => {
    await seed();
    await assertFails(setDoc(doc(stranger(), p('publicSlides', 's2')), slide()));
    await assertFails(setDoc(doc(parent(), p('publicSlides', 's2')), slide()));
    await assertFails(setDoc(doc(teacher(), p('publicSlides', 's2')), slide()));
    await assertFails(setDoc(doc(office(), p('publicSlides', 's2')), slide()));
    await assertSucceeds(setDoc(doc(admin(), p('publicSlides', 's2')), slide()));

    await assertFails(deleteDoc(doc(stranger(), p('publicSlides', 's2'))));
    await assertFails(deleteDoc(doc(teacher(), p('publicSlides', 's2'))));
    await assertSucceeds(deleteDoc(doc(admin(), p('publicSlides', 's2'))));
  });

  it('refuses anything that is not a JPEG data URL', async () => {
    await seed();
    await assertFails(setDoc(doc(admin(), p('publicSlides', 's3')),
      slide({ jpeg: 'https://example.com/picture.jpg' })));
    await assertFails(setDoc(doc(admin(), p('publicSlides', 's3')),
      slide({ jpeg: 'data:text/html,<script>alert(1)</script>' })));
    await assertFails(setDoc(doc(admin(), p('publicSlides', 's3')), slide({ jpeg: 42 })));
  });

  it('refuses a picture too big to sit on a public page', async () => {
    await seed();
    const huge = `data:image/jpeg;base64,${'a'.repeat(200_001)}`;
    await assertFails(setDoc(doc(admin(), p('publicSlides', 's4')), slide({ jpeg: huge })));
  });

  it('refuses a caption long enough to be an essay', async () => {
    await seed();
    await assertFails(setDoc(doc(admin(), p('publicSlides', 's5')),
      slide({ caption: 'x'.repeat(200) })));
  });

  it('stamps a slide too', async () => {
    await seed();
    await assertFails(setDoc(doc(admin(), p('publicSlides', 's6')),
      { jpeg: 'data:image/jpeg;base64,abc', caption: 'No stamp', order: 1 }));
  });

  // ---- the figures, the committee and the place --------------------------
  //
  // These three needed NO new rule: they are documents inside publicInfo,
  // which was already public to read and ADMIN-only to write. This test is
  // here so that stays true rather than being true by accident.

  it('treats figures, committee and place like the rest of publicInfo', async () => {
    await seed();
    const figures = { students: 128, teachers: 9, updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(stranger(), p('publicInfo', 'figures')), figures));
    await assertFails(setDoc(doc(teacher(), p('publicInfo', 'figures')), figures));
    await assertSucceeds(setDoc(doc(admin(), p('publicInfo', 'figures')), figures));
    await assertSucceeds(getDoc(doc(stranger(), p('publicInfo', 'figures'))));

    const place = { mapUrl: 'https://maps.example/x', landmark: 'By the bazaar', updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(office(), p('publicInfo', 'place')), place));
    await assertSucceeds(setDoc(doc(admin(), p('publicInfo', 'place')), place));
    await assertSucceeds(getDoc(doc(stranger(), p('publicInfo', 'place'))));
  });

  it('does NOT let the figures become a way to count the children', async () => {
    // The whole reason the totals are copied: a stranger who can read
    // "students: 128" still cannot read one student.
    await seed();
    await assertSucceeds(setDoc(doc(admin(), p('publicInfo', 'figures')),
      { students: 128, updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(stranger(), p('publicInfo', 'figures'))));
    await assertFails(getDocs(collection(stranger(), p('students'))));
    await assertFails(getDoc(doc(stranger(), p('students', '1'))));
    await assertFails(getDocs(collection(stranger(), p('staff'))));
  });

  // ---- the staff list ----------------------------------------------------

  const member = (over: Record<string, unknown> = {}) => ({
    name: 'Abdul Karim',
    designation: 'Assistant Teacher',
    subject: 'Mathematics',
    group: 'TEACHING',
    order: 1,
    updatedAt: serverTimestamp(),
    ...over,
  });

  it('lets anybody at all read the staff list — that is the point of it', async () => {
    await seed();
    await assertSucceeds(setDoc(doc(admin(), p('publicStaff', '1')), member()));
    await assertSucceeds(getDoc(doc(stranger(), p('publicStaff', '1'))));
    await assertSucceeds(getDocs(collection(stranger(), p('publicStaff'))));
  });

  it('lets only the ADMIN publish a person or take one down', async () => {
    await seed();
    await assertFails(setDoc(doc(stranger(), p('publicStaff', '2')), member()));
    await assertFails(setDoc(doc(parent(), p('publicStaff', '2')), member()));
    await assertFails(setDoc(doc(teacher(), p('publicStaff', '2')), member()));
    await assertFails(setDoc(doc(office(), p('publicStaff', '2')), member()));
    await assertSucceeds(setDoc(doc(admin(), p('publicStaff', '2')), member()));

    await assertFails(deleteDoc(doc(teacher(), p('publicStaff', '2'))));
    await assertSucceeds(deleteDoc(doc(admin(), p('publicStaff', '2'))));
  });

  // THE RULE THIS COLLECTION EXISTS FOR.
  //
  // The admin is trusted to publish a staff list. The admin is NOT trusted to
  // get every field right every time, and nor is any page written later by
  // anybody. hasOnly() means a forbidden field is refused by the database,
  // not merely left out by a well-behaved client.
  it('REFUSES a private field even from the ADMIN, which is the whole point', async () => {
    await seed();
    for (const leak of [
      { nid: '1234567890' },
      { bankAccount: '0123456789012' },
      { mobileNo: '01700000000' },
      { email: 'someone@example.school' },
      { dob: '1980-01-01' },
      { address: 'Somewhere' },
      { payScale: '12500-30230' },
      { payGrade: '11' },
      { increments: 4 },
      { indexNo: 'N9000001' },
      { staffStatus: 'ACTIVE' },
      { anythingAtAll: 'x' },
    ]) {
      await assertFails(setDoc(doc(admin(), p('publicStaff', '3')), member(leak)));
    }
    // and the same document without the extra field is fine
    await assertSucceeds(setDoc(doc(admin(), p('publicStaff', '3')), member()));
  });

  it('insists on a real name and a real group', async () => {
    await seed();
    await assertFails(setDoc(doc(admin(), p('publicStaff', '4')), member({ name: '' })));
    await assertFails(setDoc(doc(admin(), p('publicStaff', '4')), member({ name: 42 })));
    await assertFails(setDoc(doc(admin(), p('publicStaff', '4')),
      member({ name: 'x'.repeat(120) })));
    await assertFails(setDoc(doc(admin(), p('publicStaff', '4')), member({ group: 'STUDENT' })));
    await assertFails(setDoc(doc(admin(), p('publicStaff', '4')), member({ order: 'first' })));
  });

  it('takes a photograph only as a JPEG data URL, within budget', async () => {
    await seed();
    await assertSucceeds(setDoc(doc(admin(), p('publicStaff', '5')),
      member({ jpeg: 'data:image/jpeg;base64,abc' })));
    await assertFails(setDoc(doc(admin(), p('publicStaff', '5')),
      member({ jpeg: 'https://example.com/face.jpg' })));
    await assertFails(setDoc(doc(admin(), p('publicStaff', '5')),
      member({ jpeg: 'data:image/svg+xml;base64,abc' })));
    await assertFails(setDoc(doc(admin(), p('publicStaff', '5')),
      member({ jpeg: `data:image/jpeg;base64,${'a'.repeat(200_001)}` })));
  });

  it('stamps a staff member too', async () => {
    await seed();
    await assertFails(setDoc(doc(admin(), p('publicStaff', '6')),
      { name: 'No Stamp', group: 'TEACHING', order: 1 }));
  });

  it('does NOT let the public list become a way into the staff records', async () => {
    // The same argument as the figures: a stranger may read the published
    // name and job, and still cannot reach the record it was copied from.
    await seed();
    await assertSucceeds(setDoc(doc(admin(), p('publicStaff', '7')), member()));
    await assertSucceeds(getDoc(doc(stranger(), p('publicStaff', '7'))));
    await assertFails(getDocs(collection(stranger(), p('staff'))));
    await assertFails(getDoc(doc(stranger(), p('staff', '7'))));
    await assertFails(getDoc(doc(stranger(), p('staffPhotos', '7'))));
    // and a teacher still cannot read a colleague's record either
    await assertFails(getDoc(doc(teacher(), p('staff', '7'))));
  });

  it('opens NOTHING else — the private collections are untouched', async () => {
    // The point of copying into public* collections rather than relaxing a
    // rule: a stranger still cannot reach a student, a result or a payment.
    await assertFails(getDoc(doc(stranger(), p('students', '1'))));
    await assertFails(getDocs(collection(stranger(), p('students'))));
    await assertFails(getDocs(collection(stranger(), p('results'))));
    await assertFails(getDocs(collection(stranger(), p('payments'))));
    await assertFails(getDoc(doc(stranger(), p('settings', 'school'))));
  });
});

describe('a teacher enters only their own papers', () => {
  const paper = (subjectId: string, classId = '61') => ({
    examId: 'HALF_YEARLY-2026', studentId: '76', subjectId, subjectName: subjectId,
    marks: 70, absent: false, classId, rollNo: 76, fullMarks: 100, isOptional: false,
    updatedAt: serverTimestamp(),
  });
  const at = (subjectId: string, classId = '61') =>
    p('results', `HALF_YEARLY-2026__76__${subjectId}__${classId}`);

  it('saves the paper they were given', async () => {
    await assertSucceeds(
      setDoc(doc(teacher(), at('ENGLISH_1ST_PAPER')), paper('ENGLISH_1ST_PAPER')),
    );
  });

  it('REFUSES another subject in the same class', async () => {
    await assertFails(
      setDoc(doc(teacher(), at('MATHEMATICS')), paper('MATHEMATICS')),
    );
  });

  it('REFUSES their own subject in a class that is not theirs', async () => {
    await assertFails(
      setDoc(doc(teacher(), at('ENGLISH_1ST_PAPER', '71')), paper('ENGLISH_1ST_PAPER', '71')),
    );
  });

  it('gives a teacher who has been given NOTHING no paper at all', async () => {
    await assertFails(
      setDoc(doc(unassigned(), at('ENGLISH_1ST_PAPER')), paper('ENGLISH_1ST_PAPER')),
    );
  });

  it('lets the ADMIN save any paper, assigned to nobody', async () => {
    await assertSucceeds(
      setDoc(doc(admin(), at('MATHEMATICS')), paper('MATHEMATICS')),
    );
  });

  it('still refuses ACCOUNTS and OFFICE, whatever is on their document', async () => {
    await assertFails(setDoc(doc(accounts(), at('ENGLISH_1ST_PAPER')), paper('ENGLISH_1ST_PAPER')));
    await assertFails(setDoc(doc(office(), at('ENGLISH_1ST_PAPER')), paper('ENGLISH_1ST_PAPER')));
  });

  it('refuses a retired teacher even on a paper that was once theirs', async () => {
    await assertFails(setDoc(doc(retired(), at('ENGLISH_1ST_PAPER')), paper('ENGLISH_1ST_PAPER')));
  });

  it('will not let a teacher hand themselves another paper', async () => {
    // The whole thing rests on members being ADMIN-only to write.
    await assertFails(
      setDoc(doc(teacher(), p('members', 'teacher@school.test')),
        { teaches: ['61|MATHEMATICS'], updatedAt: serverTimestamp() }, { merge: true }),
    );
  });

  it('still lets a teacher READ a result that is not theirs', async () => {
    // Reading is staff-wide on purpose: result sheets are the school's.
    await assertSucceeds(getDoc(doc(teacher(), at('MATHEMATICS'))));
  });
});

describe('asking for access', () => {
  const ask = (over = {}) => ({
    email: 'hopeful@school.test', name: 'Hopeful Teacher',
    note: 'English, Class 9', status: 'PENDING',
    updatedAt: serverTimestamp(), ...over,
  });
  const mine = () => p('joinRequests', 'hopeful@school.test');

  it('lets somebody with NO access leave a request', async () => {
    await assertSucceeds(setDoc(doc(nobody(), mine()), ask()));
  });

  it('REFUSES a request written into somebody else’s row', async () => {
    await assertFails(
      setDoc(doc(nobodyElse(), mine()), ask()),
    );
  });

  it('REFUSES a body claiming an address that is not theirs', async () => {
    await assertFails(
      setDoc(doc(nobody(), mine()), ask({ email: 'admin@school.test' })),
    );
  });

  it('REFUSES anyone approving themselves', async () => {
    // The point of the whole design: the request is a note, not a grant.
    await assertFails(setDoc(doc(nobody(), mine()), ask({ status: 'APPROVED' })));
    await assertFails(setDoc(doc(nobody(), mine()), ask({ status: 'DECLINED' })));
  });

  it('REFUSES a smuggled role or paper list', async () => {
    await assertFails(setDoc(doc(nobody(), mine()), ask({ role: 'ADMIN' })));
    await assertFails(setDoc(doc(nobody(), mine()), ask({ teaches: ['61|ENGLISH_1ST_PAPER'] })));
    await assertFails(setDoc(doc(nobody(), mine()), ask({ active: true })));
  });

  it('REFUSES a nameless or oversized request', async () => {
    await assertFails(setDoc(doc(nobody(), mine()), ask({ name: '' })));
    await assertFails(setDoc(doc(nobody(), mine()), ask({ name: 'x'.repeat(81) })));
    await assertFails(setDoc(doc(nobody(), mine()), ask({ note: 'y'.repeat(301) })));
  });

  it('REFUSES one that is not stamped, like everything else here', async () => {
    await assertFails(setDoc(doc(nobody(), mine()), ask({ updatedAt: new Date(2020, 1, 1) })));
  });

  it('does NOT let the asker into anything else', async () => {
    await assertSucceeds(setDoc(doc(nobody(), mine()), ask()));
    await assertFails(getDocs(collection(nobody(), p('students'))));
    await assertFails(getDocs(collection(nobody(), p('results'))));
    await assertFails(
      setDoc(doc(nobody(), p('members', 'hopeful@school.test')),
        { email: 'hopeful@school.test', role: 'ADMIN', active: true, updatedAt: serverTimestamp() }),
    );
  });

  it('lets the asker read their OWN row but not the queue', async () => {
    await assertSucceeds(setDoc(doc(nobody(), mine()), ask()));
    await assertSucceeds(getDoc(doc(nobody(), mine())));
    await assertFails(getDocs(collection(nobody(), p('joinRequests'))));
  });

  it('will not let one asker read another’s', async () => {
    await assertSucceeds(setDoc(doc(nobody(), mine()), ask()));
    await assertFails(getDoc(doc(nobodyElse(), mine())));
  });

  it('lets the ADMIN read the queue, decline and remove', async () => {
    await assertSucceeds(setDoc(doc(nobody(), mine()), ask()));
    await assertSucceeds(getDocs(collection(admin(), p('joinRequests'))));
    await assertSucceeds(
      setDoc(doc(admin(), mine()), { status: 'DECLINED', updatedAt: serverTimestamp() },
        { merge: true }),
    );
    await assertSucceeds(deleteDoc(doc(admin(), mine())));
  });

  it('does not let a TEACHER work the queue', async () => {
    await assertSucceeds(setDoc(doc(nobody(), mine()), ask()));
    await assertFails(getDocs(collection(teacher(), p('joinRequests'))));
    await assertFails(deleteDoc(doc(teacher(), mine())));
  });

  it('refuses an unverified address, so a request costs a real mailbox', async () => {
    const unverified = env.authenticatedContext('hopeful@school.test', {
      email: 'hopeful@school.test', email_verified: false,
    }).firestore();
    await assertFails(setDoc(doc(unverified, mine()), ask()));
  });
});

describe('accounts an administrator made', () => {
  /**
   * Staff no longer confirm an address. An administrator creates the account
   * inside the app and hands the password over (web/src/data/staffaccounts.ts),
   * and plenty of schools give staff an address that receives no mail at all
   * -- under the old rule those people could never sign in to anything.
   *
   * What grants reach is the member record, which only an administrator can
   * write, so dropping the confirmation costs nothing: the pair below is the
   * whole argument. The same member doc, confirmed or not, works; no member
   * doc, confirmed or not, does not.
   */
  const unconfirmed = (email: string) =>
    env.authenticatedContext(email.replace(/\W/g, ''), { email, email_verified: false })
      .firestore();

  it('lets a member work with an unconfirmed address', async () => {
    await assertSucceeds(getDocs(collection(unconfirmed('admin@school.test'), p('students'))));
    await assertSucceeds(getDocs(collection(unconfirmed('teacher@school.test'), p('students'))));
  });

  it('still grants an unconfirmed stranger nothing', async () => {
    await assertFails(getDocs(collection(unconfirmed('nobody@nowhere.test'), p('students'))));
  });

  it('keeps the app owner behind a confirmed address', async () => {
    // isAppAdmin is the widest reach in the database and the owner certainly
    // has a working mailbox, so that one did NOT follow the others.
    const owner = unconfirmed('ocpabdurrahim@gmail.com');
    await assertFails(getDocs(collection(owner, 'schools')));
  });
});

// ---------------------------------------------------------------------------

describe('the prospectus and the signup form', () => {
  const SIGNUP = {
    name: 'A Student', phone: '01712345678', email: '', courseId: 'grammar',
    batchId: '', grade: '', note: '', status: 'NEW',
  };
  const ID = '01712345678_grammar';

  it('lets anybody at all read the courses and the batches', async () => {
    await assertSucceeds(getDocs(collection(stranger(), p('publicCourses'))));
    await assertSucceeds(getDocs(collection(stranger(), p('publicBatches'))));
  });

  it('does not let a stranger write a course', async () => {
    await assertFails(setDoc(doc(stranger(), p('publicCourses', 'fake')), {
      title: 'Free money', titleBn: '', level: '', duration: '', summary: '',
      topics: [], fee: '', order: 1, open: true, updatedAt: serverTimestamp(),
    }));
  });

  it('does not let a TEACHER write a course either -- the page is the head\'s', async () => {
    await assertFails(setDoc(doc(teacher(), p('publicCourses', 'grammar')), {
      title: 'Mine now', titleBn: '', level: '', duration: '', summary: '',
      topics: [], fee: '', order: 1, open: true, updatedAt: serverTimestamp(),
    }));
  });

  it('takes a well-formed request from somebody with no account', async () => {
    await assertSucceeds(setDoc(doc(stranger(), p('courseSignups', ID)), {
      ...SIGNUP, updatedAt: serverTimestamp(),
    }));
  });

  // THE control. Without it an open create is an open write, and a loop
  // could fill the project.
  it('REFUSES a request whose id is not the number and the course', async () => {
    await assertFails(setDoc(doc(stranger(), p('courseSignups', 'anything-i-like')), {
      ...SIGNUP, updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(stranger(), p('courseSignups', '01712345678_academic')), {
      ...SIGNUP, updatedAt: serverTimestamp(),
    }));
  });

  it('refuses a second request for the same number and course', async () => {
    const ref = () => doc(stranger(), p('courseSignups', ID));
    await assertSucceeds(setDoc(ref(), { ...SIGNUP, updatedAt: serverTimestamp() }));
    // Not an overwrite: the first request stands, name and all.
    await assertFails(setDoc(ref(), {
      ...SIGNUP, name: 'Someone Else', updatedAt: serverTimestamp(),
    }));
  });

  it('refuses a number that is not a mobile number', async () => {
    for (const phone of ['12345', '0171234567', '0121234567', '+8801712345678']) {
      await assertFails(setDoc(doc(stranger(), p('courseSignups', `${phone}_grammar`)), {
        ...SIGNUP, phone, updatedAt: serverTimestamp(),
      }));
    }
  });

  it('refuses a request against a course the school does not offer', async () => {
    await assertFails(setDoc(doc(stranger(), p('courseSignups', '01712345678_nosuch')), {
      ...SIGNUP, courseId: 'nosuch', updatedAt: serverTimestamp(),
    }));
  });

  it('refuses a request that files itself as already enrolled', async () => {
    await assertFails(setDoc(doc(stranger(), p('courseSignups', ID)), {
      ...SIGNUP, status: 'ENROLLED', updatedAt: serverTimestamp(),
    }));
  });

  it('refuses a field nobody here invented', async () => {
    await assertFails(setDoc(doc(stranger(), p('courseSignups', ID)), {
      ...SIGNUP, role: 'ADMIN', updatedAt: serverTimestamp(),
    }));
  });

  it('refuses an unstamped request, like everything else here', async () => {
    await assertFails(setDoc(doc(stranger(), p('courseSignups', ID)), { ...SIGNUP }));
  });

  it('refuses a note or a name longer than the form allows', async () => {
    await assertFails(setDoc(doc(stranger(), p('courseSignups', ID)), {
      ...SIGNUP, note: 'x'.repeat(301), updatedAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(stranger(), p('courseSignups', ID)), {
      ...SIGNUP, name: 'x'.repeat(81), updatedAt: serverTimestamp(),
    }));
  });

  // The privacy half. These documents carry a child's name and a parent's
  // number, and the id IS the number -- so an open get would be a phone
  // book one lookup at a time.
  it('lets NOBODY outside the office read a request back', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), p('courseSignups', ID)), SIGNUP);
    });
    await assertFails(getDoc(doc(stranger(), p('courseSignups', ID))));
    await assertFails(getDocs(collection(stranger(), p('courseSignups'))));
    await assertFails(getDoc(doc(teacher(), p('courseSignups', ID))));
    await assertFails(getDocs(collection(parent(), p('courseSignups'))));
    await assertSucceeds(getDocs(collection(admin(), p('courseSignups'))));
    await assertSucceeds(getDocs(collection(office(), p('courseSignups'))));
  });

  it('lets the office mark a request contacted, and nobody else', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), p('courseSignups', ID)), SIGNUP);
    });
    await assertFails(updateDoc(doc(stranger(), p('courseSignups', ID)), {
      status: 'DECLINED', updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(office(), p('courseSignups', ID)), {
      status: 'CONTACTED', updatedAt: serverTimestamp(),
    }));
  });

  it('lets only an administrator delete a request', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), p('courseSignups', ID)), SIGNUP);
    });
    await assertFails(deleteDoc(doc(stranger(), p('courseSignups', ID))));
    await assertFails(deleteDoc(doc(office(), p('courseSignups', ID))));
    await assertSucceeds(deleteDoc(doc(admin(), p('courseSignups', ID))));
  });
});

// ---------------------------------------------------------------------------

describe('CLASS_TEACHER role scoped to assigned class', () => {
  const validPhoto = (bytes = 1000) => 'data:image/jpeg;base64,' + 'A'.repeat(bytes);

  it('has general teaching permissions (integrations, attendance day, attendanceMarks, results)', async () => {
    await assertSucceeds(getDoc(doc(classTeacher(), p('integrations', 'gemini'))));
    await assertFails(
      setDoc(doc(classTeacher(), p('integrations', 'gemini')), {
        geminiApiKey: 'nope', updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(
      setDoc(doc(classTeacher(), p('attendance', '2026-11-16')), {
        date: '2026-11-16', updatedAt: serverTimestamp(),
      }),
    );

    // Can mark attendance for their assigned class 63, not 61 or 62
    await assertSucceeds(
      setDoc(doc(classTeacher(), p('attendanceMarks', '2026-11-16_81')), {
        studentId: '81', classId: '63', rollNo: 81, date: '2026-11-16',
        status: 'P', markedVia: 'MANUAL',
        markedBy: 'classteacher@school.test', markedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(classTeacher(), p('attendanceMarks', '2026-11-16_76')), {
        studentId: '76', classId: '61', rollNo: 76, date: '2026-11-16',
        status: 'P', markedVia: 'MANUAL',
        markedBy: 'classteacher@school.test', markedAt: serverTimestamp(),
      }),
    );

    // Can enter marks for assigned paper 63|BANGLA, not unassigned papers
    await assertSucceeds(
      setDoc(doc(classTeacher(), p('results', 'HALF_YEARLY-2026__81__BANGLA__63')), {
        examId: 'HALF_YEARLY-2026', studentId: '81', subjectId: 'BANGLA',
        classId: '63', marks: 75, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(classTeacher(), p('results', 'HALF_YEARLY-2026__81__MATHEMATICS__63')), {
        examId: 'HALF_YEARLY-2026', studentId: '81', subjectId: 'MATHEMATICS',
        classId: '63', marks: 75, updatedAt: serverTimestamp(),
      }),
    );
  });

  it('can create and update students ONLY in their assigned class', async () => {
    await assertSucceeds(
      setDoc(doc(classTeacher(), p('students', '82')), {
        fullName: 'New Class 8 Student', rollNo: 82, classId: '63',
        className: 'Class 8', section: 'A', status: 'A', updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(classTeacher(), p('students', '81')), {
        fullName: 'Student 81 Updated', mobileNo: '01799999999',
        updatedAt: serverTimestamp(),
      }),
    );

    // Denied for another class's classId on create
    await assertFails(
      setDoc(doc(classTeacher(), p('students', '83')), {
        fullName: 'Wrong Class Student', rollNo: 83, classId: '61',
        className: 'Class 6', section: 'A', status: 'A', updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(classTeacher(), p('students', '84')), {
        fullName: 'No Class Student', rollNo: 84, classId: '',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(classTeacher(), p('students', '85')), {
        fullName: 'Nonexistent Class Student', rollNo: 85, classId: '999',
        updatedAt: serverTimestamp(),
      }),
    );

    // Denied when updating a student in another class
    await assertFails(
      updateDoc(doc(classTeacher(), p('students', '76')), {
        fullName: 'Hijacked', updatedAt: serverTimestamp(),
      }),
    );

    // Denied when trying to move a student out of their class or into another class
    await assertFails(
      updateDoc(doc(classTeacher(), p('students', '81')), {
        classId: '61', updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(classTeacher(), p('students', '81')), {
        classId: '62', updatedAt: serverTimestamp(),
      }),
    );

    // Denied without stamp or with invalid fullName
    await assertFails(
      setDoc(doc(classTeacher(), p('students', '86')), {
        fullName: 'Unstamped', rollNo: 86, classId: '63',
      }),
    );
    await assertFails(
      setDoc(doc(classTeacher(), p('students', '87')), {
        fullName: '', rollNo: 87, classId: '63', updatedAt: serverTimestamp(),
      }),
    );
  });

  it('can create, update, and delete studentPhotos ONLY for students in their assigned class', async () => {
    await assertSucceeds(
      setDoc(doc(classTeacher(), p('studentPhotos', '81')), {
        jpeg: validPhoto(), bytes: 750,
        updatedBy: 'classteacher@school.test', updatedAt: new Date(),
      }),
    );
    await assertSucceeds(deleteDoc(doc(classTeacher(), p('studentPhotos', '81'))));

    // Denied for student in another class or nonexistent student
    await assertFails(
      setDoc(doc(classTeacher(), p('studentPhotos', '76')), {
        jpeg: validPhoto(), bytes: 750,
        updatedBy: 'classteacher@school.test', updatedAt: new Date(),
      }),
    );
    await assertFails(deleteDoc(doc(classTeacher(), p('studentPhotos', '76'))));
    await assertFails(
      setDoc(doc(classTeacher(), p('studentPhotos', '999')), {
        jpeg: validPhoto(), bytes: 750,
        updatedBy: 'classteacher@school.test', updatedAt: new Date(),
      }),
    );

    // Size & format guards still hold for CLASS_TEACHER
    await assertFails(
      setDoc(doc(classTeacher(), p('studentPhotos', '81')), {
        jpeg: validPhoto(200_001), bytes: 150_001,
        updatedBy: 'classteacher@school.test', updatedAt: new Date(),
      }),
    );
    await assertFails(
      setDoc(doc(classTeacher(), p('studentPhotos', '81')), {
        jpeg: 'https://example.test/photo.jpg',
        updatedBy: 'classteacher@school.test', updatedAt: new Date(),
      }),
    );
  });

  it('plain TEACHER (even when named as classTeacher on classes/61) CANNOT create/update students or studentPhotos', async () => {
    await assertFails(
      setDoc(doc(teacher(), p('students', '78')), {
        fullName: 'Plain Teacher Student', rollNo: 78, classId: '61',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('students', '76')), {
        fullName: 'Modified by Plain Teacher', updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(teacher(), p('studentPhotos', '76')), {
        jpeg: validPhoto(), bytes: 750,
        updatedBy: 'teacher@school.test', updatedAt: new Date(),
      }),
    );
  });

  it('inactive CLASS_TEACHER cannot manage students or photos', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, p('classes', '64')), {
        className: 'Class 9', section: 'A', displayName: 'Class 9 - A',
        sortOrder: 4, active: true, classTeacher: 'retiredct@school.test', updatedAt: new Date(),
      });
      await setDoc(doc(db, p('students', '91')), {
        fullName: 'Student 91', rollNo: 91, classId: '64', updatedAt: new Date(),
      });
    });

    await assertFails(
      setDoc(doc(retiredClassTeacher(), p('students', '92')), {
        fullName: 'Should Fail', rollNo: 92, classId: '64', updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(retiredClassTeacher(), p('students', '91')), {
        fullName: 'Should Fail', updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(retiredClassTeacher(), p('studentPhotos', '91')), {
        jpeg: validPhoto(), bytes: 750,
        updatedBy: 'retiredct@school.test', updatedAt: new Date(),
      }),
    );
  });

  it('can read feeHeads, feeStructure, discounts, and payments, and collect/settle payments ONLY for their assigned class', async () => {
    const sampleLine = {
      feeHeadId: 'TUITION',
      headName: 'Tuition Fee',
      sessionYear: '2026',
      periodLabel: 'JAN-2026',
      grossAmount: 300,
      discountAmount: 0,
      amountPaid: 300,
    };

    // Reads allowed on feeHeads, feeStructure, discounts, payments
    await assertSucceeds(getDoc(doc(classTeacher(), p('feeHeads', 'TUITION'))));
    await assertSucceeds(getDocs(collection(classTeacher(), p('feeHeads'))));
    await assertSucceeds(getDoc(doc(classTeacher(), p('feeStructure', 'TUITION_Class 6_2026'))));
    await assertSucceeds(getDocs(collection(classTeacher(), p('feeStructure'))));
    await assertSucceeds(getDoc(doc(classTeacher(), p('discounts', 'DISC-81'))));
    await assertSucceeds(getDocs(collection(classTeacher(), p('discounts'))));
    await assertSucceeds(getDoc(doc(classTeacher(), p('payments', 'RCPT-000001'))));
    await assertSucceeds(getDocs(collection(classTeacher(), p('payments'))));

    // Cannot mutate rate card or discounts
    await assertFails(
      setDoc(doc(classTeacher(), p('feeHeads', 'EXTRA')), {
        headCode: 'EXTRA', headName: 'Extra', frequency: 'MONTHLY',
        active: true, sortOrder: 2, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(classTeacher(), p('feeStructure', 'EXTRA_Class 8_2026')), {
        feeHeadId: 'EXTRA', className: 'Class 8', sessionYear: '2026',
        amount: 100, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(classTeacher(), p('discounts', 'DISC-81')), {
        studentId: '81', feeHeadId: 'TUITION', amount: 200, updatedAt: serverTimestamp(),
      }),
    );

    // CAN create a PAID payment for Student '81' (in class '63')
    await assertSucceeds(
      setDoc(doc(classTeacher(), p('payments', 'RCPT-000101')), {
        receiptNo: 'RCPT-000101',
        studentId: '81',
        studentName: 'Student 81',
        classLabel: 'Class 8 - A',
        rollNo: 81,
        totalAmount: 300,
        method: 'Cash',
        paymentDate: '2026-12-16',
        status: 'PAID',
        lines: [sampleLine],
        createdBy: 'classteacher@school.test',
      }),
    );

    // CAN create an UNPAID challan for Student '81' (in class '63') and settle it to PAID
    await assertSucceeds(
      setDoc(doc(classTeacher(), p('payments', 'RCPT-000102')), {
        receiptNo: 'RCPT-000102',
        studentId: '81',
        studentName: 'Student 81',
        classLabel: 'Class 8 - A',
        rollNo: 81,
        totalAmount: 0,
        billedTotal: 300,
        method: 'Bank',
        paymentDate: '2026-12-16',
        status: 'UNPAID',
        lines: [{ ...sampleLine, amountPaid: 0, billedAmount: 300, pendingDiscount: 0 }],
        createdBy: 'classteacher@school.test',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(classTeacher(), p('payments', 'RCPT-000102')), {
        status: 'PAID',
        totalAmount: 300,
        method: 'Cash',
        paymentDate: '2026-12-17',
        remarks: 'Collected by class teacher',
        paidBy: 'classteacher@school.test',
        paidAt: serverTimestamp(),
        lines: [sampleLine],
      }),
    );

    // Once settled to PAID, cannot be edited again
    await assertFails(
      updateDoc(doc(classTeacher(), p('payments', 'RCPT-000102')), {
        totalAmount: 1,
      }),
    );

    // CANNOT create a payment with spoofed createdBy
    await assertFails(
      setDoc(doc(classTeacher(), p('payments', 'RCPT-000103')), {
        receiptNo: 'RCPT-000103',
        studentId: '81',
        totalAmount: 300,
        method: 'Cash',
        paymentDate: '2026-12-16',
        status: 'PAID',
        lines: [sampleLine],
        createdBy: 'accounts@school.test',
      }),
    );

    // CANNOT create a PAID or UNPAID payment for Student '76' (in class '61') or nonexistent student
    await assertFails(
      setDoc(doc(classTeacher(), p('payments', 'RCPT-000104')), {
        receiptNo: 'RCPT-000104',
        studentId: '76',
        totalAmount: 300,
        method: 'Cash',
        paymentDate: '2026-12-16',
        status: 'PAID',
        lines: [sampleLine],
        createdBy: 'classteacher@school.test',
      }),
    );
    await assertFails(
      setDoc(doc(classTeacher(), p('payments', 'RCPT-000105')), {
        receiptNo: 'RCPT-000105',
        studentId: '76',
        totalAmount: 0,
        method: 'Bank',
        paymentDate: '2026-12-16',
        status: 'UNPAID',
        lines: [{ ...sampleLine, amountPaid: 0 }],
        createdBy: 'classteacher@school.test',
      }),
    );
    await assertFails(
      setDoc(doc(classTeacher(), p('payments', 'RCPT-000106')), {
        receiptNo: 'RCPT-000106',
        studentId: '999',
        totalAmount: 300,
        method: 'Cash',
        paymentDate: '2026-12-16',
        status: 'PAID',
        lines: [sampleLine],
        createdBy: 'classteacher@school.test',
      }),
    );

    // CANNOT settle an UNPAID challan belonging to Student '76' (in class '61')
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), p('payments', 'RCPT-000107')), {
        receiptNo: 'RCPT-000107',
        studentId: '76',
        totalAmount: 0,
        method: 'Bank',
        paymentDate: '2026-12-16',
        status: 'UNPAID',
        lines: [{ ...sampleLine, amountPaid: 0 }],
        createdBy: 'accounts@school.test',
      });
    });
    await assertFails(
      updateDoc(doc(classTeacher(), p('payments', 'RCPT-000107')), {
        status: 'PAID',
        totalAmount: 300,
        method: 'Cash',
        paymentDate: '2026-12-17',
        lines: [sampleLine],
      }),
    );

    // CAN delete an UNPAID payment for Student '81' (in their assigned class '63')
    await assertSucceeds(
      setDoc(doc(classTeacher(), p('payments', 'RCPT-000108')), {
        receiptNo: 'RCPT-000108',
        studentId: '81',
        totalAmount: 0,
        method: 'Bank',
        paymentDate: '2026-12-16',
        status: 'UNPAID',
        lines: [{ ...sampleLine, amountPaid: 0 }],
        createdBy: 'classteacher@school.test',
      }),
    );
    await assertSucceeds(deleteDoc(doc(classTeacher(), p('payments', 'RCPT-000108'))));

    // CANNOT delete a PAID payment for Student '81', nor a legacy payment without `status`
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), p('payments', 'RCPT-000109')), {
        receiptNo: 'RCPT-000109',
        studentId: '81',
        totalAmount: 300,
        method: 'Cash',
        paymentDate: '2026-12-16',
        lines: [sampleLine],
        createdBy: 'accounts@school.test',
      });
    });
    await assertFails(deleteDoc(doc(classTeacher(), p('payments', 'RCPT-000101'))));
    await assertFails(deleteDoc(doc(classTeacher(), p('payments', 'RCPT-000109'))));
    await assertFails(deleteDoc(doc(classTeacher(), p('payments', 'RCPT-000001'))));

    // CANNOT delete an UNPAID payment for Student '76' (in class '61', not their class)
    await assertFails(deleteDoc(doc(classTeacher(), p('payments', 'RCPT-000107'))));
  });

  it('plain TEACHER and retired CLASS_TEACHER still CANNOT read or write feeHeads, feeStructure, discounts, or payments', async () => {
    const sampleLine = {
      feeHeadId: 'TUITION',
      headName: 'Tuition Fee',
      sessionYear: '2026',
      periodLabel: 'JAN-2026',
      grossAmount: 300,
      discountAmount: 0,
      amountPaid: 300,
    };

    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, p('classes', '64')), {
        className: 'Class 9', section: 'A', displayName: 'Class 9 - A',
        sortOrder: 4, active: true, classTeacher: 'retiredct@school.test', updatedAt: new Date(),
      });
      await setDoc(doc(db, p('students', '91')), {
        fullName: 'Student 91', rollNo: 91, classId: '64', updatedAt: new Date(),
      });
      await setDoc(doc(db, p('payments', 'RCPT-000201')), {
        receiptNo: 'RCPT-000201', studentId: '76', totalAmount: 0,
        method: 'Bank', paymentDate: '2026-12-16', status: 'UNPAID',
        lines: [{ ...sampleLine, amountPaid: 0 }], createdBy: 'accounts@school.test',
      });
      await setDoc(doc(db, p('payments', 'RCPT-000202')), {
        receiptNo: 'RCPT-000202', studentId: '91', totalAmount: 0,
        method: 'Bank', paymentDate: '2026-12-16', status: 'UNPAID',
        lines: [{ ...sampleLine, amountPaid: 0 }], createdBy: 'accounts@school.test',
      });
    });

    // Plain TEACHER (even though named classTeacher on classes/61 for attendance)
    await assertFails(getDoc(doc(teacher(), p('feeHeads', 'TUITION'))));
    await assertFails(getDoc(doc(teacher(), p('feeStructure', 'TUITION_Class 6_2026'))));
    await assertFails(getDoc(doc(teacher(), p('discounts', 'DISC-81'))));
    await assertFails(getDoc(doc(teacher(), p('payments', 'RCPT-000001'))));
    await assertFails(
      setDoc(doc(teacher(), p('feeHeads', 'NEW')), {
        headCode: 'NEW', headName: 'New', frequency: 'MONTHLY',
        active: true, sortOrder: 2, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(teacher(), p('feeStructure', 'NEW_Class 6_2026')), {
        feeHeadId: 'NEW', className: 'Class 6', sessionYear: '2026',
        amount: 100, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(teacher(), p('discounts', 'DISC-76')), {
        studentId: '76', feeHeadId: 'TUITION', amount: 50, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(teacher(), p('payments', 'RCPT-000203')), {
        receiptNo: 'RCPT-000203', studentId: '76', totalAmount: 300,
        method: 'Cash', paymentDate: '2026-12-16', status: 'PAID',
        lines: [sampleLine], createdBy: 'teacher@school.test',
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('payments', 'RCPT-000201')), {
        status: 'PAID', totalAmount: 300, method: 'Cash',
        paymentDate: '2026-12-17', lines: [sampleLine],
      }),
    );
    await assertFails(deleteDoc(doc(teacher(), p('payments', 'RCPT-000201'))));

    // Retired CLASS_TEACHER
    await assertFails(getDoc(doc(retiredClassTeacher(), p('feeHeads', 'TUITION'))));
    await assertFails(getDoc(doc(retiredClassTeacher(), p('feeStructure', 'TUITION_Class 6_2026'))));
    await assertFails(getDoc(doc(retiredClassTeacher(), p('discounts', 'DISC-81'))));
    await assertFails(getDoc(doc(retiredClassTeacher(), p('payments', 'RCPT-000001'))));
    await assertFails(
      setDoc(doc(retiredClassTeacher(), p('feeHeads', 'NEW')), {
        headCode: 'NEW', headName: 'New', frequency: 'MONTHLY',
        active: true, sortOrder: 2, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(retiredClassTeacher(), p('feeStructure', 'NEW_Class 9_2026')), {
        feeHeadId: 'NEW', className: 'Class 9', sessionYear: '2026',
        amount: 100, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(retiredClassTeacher(), p('discounts', 'DISC-91')), {
        studentId: '91', feeHeadId: 'TUITION', amount: 50, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(retiredClassTeacher(), p('payments', 'RCPT-000204')), {
        receiptNo: 'RCPT-000204', studentId: '91', totalAmount: 300,
        method: 'Cash', paymentDate: '2026-12-16', status: 'PAID',
        lines: [sampleLine], createdBy: 'retiredct@school.test',
      }),
    );
    await assertFails(
      updateDoc(doc(retiredClassTeacher(), p('payments', 'RCPT-000202')), {
        status: 'PAID', totalAmount: 300, method: 'Cash',
        paymentDate: '2026-12-17', lines: [sampleLine],
      }),
    );
    await assertFails(deleteDoc(doc(retiredClassTeacher(), p('payments', 'RCPT-000202'))));
  });
});

describe('staff self-profile view and update', () => {
  const validPhoto = (bytes = 1000) => 'data:image/jpeg;base64,' + 'A'.repeat(bytes);

  it('staff can update ONLY their own members/{email}.name, never role/active/deleted/teaches', async () => {
    await assertSucceeds(
      updateDoc(doc(teacher(), p('members', 'teacher@school.test')), {
        name: 'Abdul Karim', updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(classTeacher(), p('members', 'classteacher@school.test')), {
        name: 'Class Teacher Name', updatedAt: serverTimestamp(),
      }),
    );

    // Cannot update someone else's member doc
    await assertFails(
      updateDoc(doc(teacher(), p('members', 'classteacher@school.test')), {
        name: 'Hijacked', updatedAt: serverTimestamp(),
      }),
    );

    // Cannot escalate role, toggle active/deleted, widen teaches, or add extra fields
    await assertFails(
      updateDoc(doc(teacher(), p('members', 'teacher@school.test')), {
        name: 'Abdul Karim', role: 'ADMIN', updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('members', 'teacher@school.test')), {
        role: 'CLASS_TEACHER', updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('members', 'teacher@school.test')), {
        teaches: ['61|MATHEMATICS'], updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('members', 'teacher@school.test')), {
        active: false, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('members', 'teacher@school.test')), {
        deleted: true, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('members', 'teacher@school.test')), {
        name: 'Abdul Karim', extraField: 'x', updatedAt: serverTimestamp(),
      }),
    );

    // Name validation & timestamp checks
    await assertFails(
      updateDoc(doc(teacher(), p('members', 'teacher@school.test')), {
        name: '', updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('members', 'teacher@school.test')), {
        name: 'x'.repeat(121), updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('members', 'teacher@school.test')), {
        name: 123, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('members', 'teacher@school.test')), {
        name: 'Unstamped',
      }),
    );

    // Retired/inactive staff cannot update their member doc
    await assertFails(
      updateDoc(doc(retired(), p('members', 'retired@school.test')), {
        name: 'Back In', updatedAt: serverTimestamp(),
      }),
    );
  });

  it('staff can read their own staff/{id} doc (get & scoped query), not others', async () => {
    await assertSucceeds(getDoc(doc(teacher(), p('staff', '10'))));
    await assertSucceeds(getDoc(doc(classTeacher(), p('staff', '11'))));
    await assertSucceeds(
      getDocs(query(collection(teacher(), p('staff')), where('email', '==', 'teacher@school.test'))),
    );

    // Denied for other staff docs or whole-collection list
    await assertFails(getDoc(doc(teacher(), p('staff', '11'))));
    await assertFails(getDoc(doc(teacher(), p('staff', '12'))));
    await assertFails(getDocs(collection(teacher(), p('staff'))));

    // Denied for retired staff even on their own doc
    await assertFails(getDoc(doc(retired(), p('staff', '13'))));
  });

  it('staff can update their own editable staff/{id} fields, and CANNOT alter payScale/staffStatus/etc.', async () => {
    await assertSucceeds(
      updateDoc(doc(teacher(), p('staff', '10')), {
        fullName: 'Abdul Karim Mia',
        fullNameBn: 'আব্দুল করিম মিয়া',
        mobileNo: '01788888888',
        address: 'Dhaka',
        homeDistrict: 'Kishoreganj',
        dob: '1985-01-01',
        gender: 'Male',
        bloodGroup: 'O+',
        nid: '1985123456789',
        bankAccount: '1122334455',
        subjectName: 'English',
        updatedAt: serverTimestamp(),
      }),
    );

    // Can also clear an optional field via deleteField()
    await assertSucceeds(
      updateDoc(doc(teacher(), p('staff', '10')), {
        address: deleteField(),
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(
      updateDoc(doc(classTeacher(), p('staff', '11')), {
        mobileNo: '01811111111',
        updatedAt: serverTimestamp(),
      }),
    );

    // Cannot create a staff doc
    await assertFails(
      setDoc(doc(teacher(), p('staff', '99')), {
        fullName: 'Self Created', email: 'teacher@school.test',
        staffStatus: 'ACTIVE', updatedAt: serverTimestamp(),
      }),
    );

    // Cannot edit someone else's staff doc
    await assertFails(
      updateDoc(doc(teacher(), p('staff', '12')), {
        fullName: 'Hijacked', updatedAt: serverTimestamp(),
      }),
    );

    // Cannot alter protected payroll, status, role/identity fields
    for (const forbidden of [
      { payScale: '99999-99999' },
      { payGrade: '1' },
      { joinScale: '99999-99999' },
      { increments: 20 },
      { staffStatus: 'LEFT' },
      { indexNo: 'N0000001' },
      { pdsId: 'PDS-1' },
      { designation: 'Principal' },
      { joinDate: '2000-01-01' },
      { staffType: 'NON_TEACHING' },
      { email: 'otherstaff@school.test' },
      { extraArbitraryField: 'bad' },
    ]) {
      await assertFails(
        updateDoc(doc(teacher(), p('staff', '10')), {
          ...forbidden,
          updatedAt: serverTimestamp(),
        }),
      );
    }

    // Cannot set invalid fullName, oversized optional strings, or missing stamp
    await assertFails(
      updateDoc(doc(teacher(), p('staff', '10')), {
        fullName: '', updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('staff', '10')), {
        fullName: 'x'.repeat(121), updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('staff', '10')), {
        address: 'x'.repeat(301), updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('staff', '10')), {
        mobileNo: 1711111111, updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(teacher(), p('staff', '10')), {
        mobileNo: '01700000000',
      }),
    );
  });

  it('staff can read, update, and delete their own staffPhotos/{id}, not others', async () => {
    await assertSucceeds(getDoc(doc(teacher(), p('staffPhotos', '10'))));
    await assertSucceeds(getDoc(doc(classTeacher(), p('staffPhotos', '11'))));

    await assertSucceeds(
      setDoc(doc(teacher(), p('staffPhotos', '10')), {
        jpeg: validPhoto(), bytes: 750,
        updatedBy: 'teacher@school.test', updatedAt: new Date(),
      }),
    );
    await assertSucceeds(
      setDoc(doc(classTeacher(), p('staffPhotos', '11')), {
        jpeg: validPhoto(), bytes: 750,
        updatedBy: 'classteacher@school.test', updatedAt: new Date(),
      }),
    );
    await assertSucceeds(deleteDoc(doc(teacher(), p('staffPhotos', '10'))));

    // Denied for other staff photos or nonexistent staff docs
    await assertFails(getDoc(doc(teacher(), p('staffPhotos', '11'))));
    await assertFails(getDoc(doc(teacher(), p('staffPhotos', '12'))));
    await assertFails(
      setDoc(doc(teacher(), p('staffPhotos', '12')), {
        jpeg: validPhoto(), bytes: 750,
        updatedBy: 'teacher@school.test', updatedAt: new Date(),
      }),
    );
    await assertFails(deleteDoc(doc(teacher(), p('staffPhotos', '12'))));
    await assertFails(
      setDoc(doc(teacher(), p('staffPhotos', '999')), {
        jpeg: validPhoto(), bytes: 750,
        updatedBy: 'teacher@school.test', updatedAt: new Date(),
      }),
    );

    // Photo size & format checks still enforced
    await assertFails(
      setDoc(doc(teacher(), p('staffPhotos', '10')), {
        jpeg: validPhoto(200_001), bytes: 150_001,
        updatedBy: 'teacher@school.test', updatedAt: new Date(),
      }),
    );
    await assertFails(
      setDoc(doc(teacher(), p('staffPhotos', '10')), {
        jpeg: 'https://example.test/photo.jpg',
        updatedBy: 'teacher@school.test', updatedAt: new Date(),
      }),
    );

    // Retired staff cannot read/write their own staffPhoto
    await assertFails(getDoc(doc(retired(), p('staffPhotos', '13'))));
    await assertFails(
      setDoc(doc(retired(), p('staffPhotos', '13')), {
        jpeg: validPhoto(), bytes: 750,
        updatedBy: 'retired@school.test', updatedAt: new Date(),
      }),
    );
  });
});

describe('subjects and settings/classRoutine', () => {
  const appAdmin = () => who('ocpabdurrahim@gmail.com').firestore();

  it('staff and guardians read subjects; only ADMIN creates, updates, or deletes them', async () => {
    await assertSucceeds(
      setDoc(doc(admin(), p('subjects', 'BANGLA')), {
        subjectId: 'BANGLA',
        subjectName: 'Bangla',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(getDoc(doc(teacher(), p('subjects', 'BANGLA'))));
    await assertSucceeds(getDoc(doc(parent(), p('subjects', 'BANGLA'))));

    await assertFails(
      setDoc(doc(teacher(), p('subjects', 'BANGLA')), {
        subjectId: 'BANGLA',
        subjectName: 'Edited',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(deleteDoc(doc(teacher(), p('subjects', 'BANGLA'))));
    await assertFails(deleteDoc(doc(office(), p('subjects', 'BANGLA'))));
    await assertFails(deleteDoc(doc(parent(), p('subjects', 'BANGLA'))));
    await assertFails(deleteDoc(doc(stranger(), p('subjects', 'BANGLA'))));

    // Admin can delete directly (without settings/reset armed)
    await assertSucceeds(deleteDoc(doc(admin(), p('subjects', 'BANGLA'))));

    // And admin can also delete during an armed school reset (clearing(s))
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, p('subjects', 'ENGLISH')), {
        subjectId: 'ENGLISH',
        subjectName: 'English',
        updatedAt: new Date(),
      });
      await setDoc(doc(db, p('settings', 'reset')), {
        armed: true,
        armedAt: new Date(),
        updatedAt: new Date(),
      });
    });
    await assertSucceeds(deleteDoc(doc(admin(), p('subjects', 'ENGLISH'))));
  });

  it('allows staff and guardians to read settings/classRoutine, and only stamped ADMIN or appAdmin to write', async () => {
    const routinePayload = {
      periods: [{ period: 1, label: '1st', startTime: '09:30', endTime: '10:15' }],
      slots: [],
      updatedAt: serverTimestamp(),
    };

    // Unstamped write rejected even for ADMIN
    await assertFails(
      setDoc(doc(admin(), p('settings', 'classRoutine')), {
        periods: [],
        slots: [],
      }),
    );

    // Non-admins rejected
    await assertFails(setDoc(doc(teacher(), p('settings', 'classRoutine')), routinePayload));
    await assertFails(setDoc(doc(office(), p('settings', 'classRoutine')), routinePayload));
    await assertFails(setDoc(doc(accounts(), p('settings', 'classRoutine')), routinePayload));
    await assertFails(setDoc(doc(parent(), p('settings', 'classRoutine')), routinePayload));
    await assertFails(setDoc(doc(stranger(), p('settings', 'classRoutine')), routinePayload));

    // ADMIN and appAdmin succeed when stamped
    await assertSucceeds(setDoc(doc(admin(), p('settings', 'classRoutine')), routinePayload));
    await assertSucceeds(setDoc(doc(appAdmin(), p('settings', 'classRoutine')), routinePayload));

    // Staff and guardians can read; stranger and unassigned authenticated user cannot
    await assertSucceeds(getDoc(doc(teacher(), p('settings', 'classRoutine'))));
    await assertSucceeds(getDoc(doc(parent(), p('settings', 'classRoutine'))));
    await assertFails(getDoc(doc(stranger(), p('settings', 'classRoutine'))));
    await assertFails(getDoc(doc(nobody(), p('settings', 'classRoutine'))));
  });
});

describe('deleting attendance day-session and marks', () => {
  it('ADMIN can delete attendance/{date} and attendanceMarks/{markId} to reset attendance', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, p('attendance', '2026-11-15')), {
        date: '2026-11-15',
        updatedAt: new Date(),
      });
    });

    await assertSucceeds(deleteDoc(doc(admin(), p('attendance', '2026-11-15'))));
    await assertSucceeds(deleteDoc(doc(admin(), p('attendanceMarks', '2026-11-15_76'))));
  });

  it('non-admin roles (teacher, classTeacher, office, accounts, guardian) CANNOT delete attendance/{date} or attendanceMarks/{markId}', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, p('attendance', '2026-11-15')), {
        date: '2026-11-15',
        updatedAt: new Date(),
      });
    });

    const nonAdmins = [teacher, classTeacher, office, accounts, parent];
    for (const actor of nonAdmins) {
      await assertFails(deleteDoc(doc(actor(), p('attendance', '2026-11-15'))));
      await assertFails(deleteDoc(doc(actor(), p('attendanceMarks', '2026-11-15_76'))));
    }
  });
});

describe('issued documents deletion', () => {
  const seedDocuments = async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const now = new Date();
      await setDoc(doc(db, p('documents', 'TST-000001')), {
        serialNo: 'TST-000001',
        type: 'TESTIMONIAL',
        studentId: '76',
        studentName: 'Student 76',
        classLabel: 'Class 6 - A',
        rollNo: 76,
        issueDate: '2026-12-16',
        issuedBy: 'office@school.test',
        updatedAt: now,
      });
      await setDoc(doc(db, p('documents', 'TST-000002')), {
        serialNo: 'TST-000002',
        type: 'TESTIMONIAL',
        studentId: '77',
        studentName: 'Student 77',
        classLabel: 'Class 6 - A',
        rollNo: 77,
        issueDate: '2026-12-16',
        issuedBy: 'admin@school.test',
        updatedAt: now,
      });
      await setDoc(doc(db, p('documents', 'TC-000001')), {
        serialNo: 'TC-000001',
        type: 'TRANSFER',
        studentId: '76',
        studentName: 'Student 76',
        classLabel: 'Class 6 - A',
        rollNo: 76,
        issueDate: '2026-12-16',
        issuedBy: 'office@school.test',
        dateOfLeaving: '2026-12-16',
        updatedAt: now,
      });
      await setDoc(doc(db, p('documents', 'CHR-000001')), {
        serialNo: 'CHR-000001',
        type: 'CHARACTER',
        studentId: '76',
        studentName: 'Student 76',
        classLabel: 'Class 6 - A',
        rollNo: 76,
        issueDate: '2026-12-16',
        issuedBy: 'office@school.test',
        updatedAt: now,
      });
    });
  };

  it('ADMIN and OFFICE can delete a TESTIMONIAL document in schools/{s}/documents/{id}', async () => {
    await seedDocuments();
    await assertSucceeds(deleteDoc(doc(admin(), p('documents', 'TST-000001'))));
    await assertSucceeds(deleteDoc(doc(office(), p('documents', 'TST-000002'))));
  });

  it('ADMIN and OFFICE cannot delete a TRANSFER or CHARACTER document outside clearing(s)', async () => {
    await seedDocuments();
    await assertFails(deleteDoc(doc(admin(), p('documents', 'TC-000001'))));
    await assertFails(deleteDoc(doc(office(), p('documents', 'TC-000001'))));
    await assertFails(deleteDoc(doc(admin(), p('documents', 'CHR-000001'))));
    await assertFails(deleteDoc(doc(office(), p('documents', 'CHR-000001'))));

    // When settings/reset is armed, ADMIN can still clear TRANSFER and CHARACTER via clearing(s)
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), p('settings', 'reset')), {
        armed: true,
        armedAt: new Date(),
        updatedAt: new Date(),
      });
    });
    await assertSucceeds(deleteDoc(doc(admin(), p('documents', 'TC-000001'))));
    await assertSucceeds(deleteDoc(doc(admin(), p('documents', 'CHR-000001'))));
    // OFFICE still cannot delete TRANSFER/CHARACTER even while reset is armed
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), p('documents', 'TC-000002')), {
        serialNo: 'TC-000002',
        type: 'TRANSFER',
        studentId: '76',
        studentName: 'Student 76',
        classLabel: 'Class 6 - A',
        rollNo: 76,
        issueDate: '2026-12-16',
        issuedBy: 'office@school.test',
        updatedAt: new Date(),
      });
    });
    await assertFails(deleteDoc(doc(office(), p('documents', 'TC-000002'))));
  });

  it('TEACHER, CLASS_TEACHER, and ACCOUNTS cannot delete a TESTIMONIAL document', async () => {
    await seedDocuments();
    for (const actor of [teacher, classTeacher, accounts]) {
      await assertFails(deleteDoc(doc(actor(), p('documents', 'TST-000001'))));
    }
  });
});
