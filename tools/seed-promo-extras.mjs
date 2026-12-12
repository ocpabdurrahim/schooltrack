#!/usr/bin/env node
/**
 * Extra EMULATOR-ONLY demo data, so the finance screens have something to
 * show when capturing promo footage.
 *
 * tools/seed-emulator.mjs fills classes, students, exams and marks, but
 * leaves fees, expenses and the noticeboard empty -- which is honest, and
 * makes "Nothing has been paid", "0 collected" and "NOTHING ON THE BOARD
 * YET" the frames a promo would otherwise have to use.
 *
 *   firebase emulators:start --only firestore,auth
 *   node tools/seed-emulator.mjs
 *   node tools/seed-promo-extras.mjs     <-- this file
 *
 * Deliberately leaves roughly a third of the class unpaid, so the Dues
 * screen shows real outstanding money instead of a cheerful zero.
 *
 * It refuses to run unless the emulator host variables are set, so it can
 * never be pointed at the real project.
 */
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

if (!process.env.FIRESTORE_EMULATOR_HOST) process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
if (!/127\.0\.0\.1|localhost/.test(process.env.FIRESTORE_EMULATOR_HOST)) {
  throw new Error('refusing to run against anything but the emulator');
}

const PROJECT = 'schooltrack-1941';
const SCHOOL = 'matkhola';
const SESSION = '2026';
const BY = 'admin@test.local';

initializeApp({ projectId: PROJECT });
const db = getFirestore();
const school = db.collection('schools').doc(SCHOOL);
const now = FieldValue.serverTimestamp();
const stamp = (o) => ({ ...o, updatedAt: now, createdAt: now });

// ------------------------------------------------------------- fee heads
const HEADS = [
  { headCode: 'TUITION', headName: 'Tuition fee', frequency: 'MONTHLY', sortOrder: 1 },
  { headCode: 'EXAM', headName: 'Exam fee', frequency: 'EXAM', sortOrder: 2 },
  { headCode: 'ADMISSION', headName: 'Admission fee', frequency: 'ONE_TIME', sortOrder: 3 },
];
const AMOUNT = { TUITION: 350, EXAM: 250, ADMISSION: 1500 };

for (const h of HEADS) {
  await school.collection('feeHeads').doc(h.headCode).set(
    stamp({ feeHeadId: h.headCode, ...h, active: true }), { merge: true },
  );
  for (const className of ['Class 6', 'Class 7', 'Class 9']) {
    const id = `${h.headCode}_${className}_${SESSION}`.replace(/\s+/g, '-');
    await school.collection('feeStructure').doc(id).set(stamp({
      id, feeHeadId: h.headCode, className, sessionYear: SESSION, amount: AMOUNT[h.headCode],
    }), { merge: true });
  }
}
console.log(`fee heads: ${HEADS.length}, structure rows: ${HEADS.length * 3}`);

// -------------------------------------------------------------- payments
const studentsSnap = await school.collection('students').get();
// studentId is the DOCUMENT id, not a field -- the student docs carry
// fullName, rollNo, classId, className, section, groupName, religion, status.
const students = studentsSnap.docs
  .map((d) => ({ studentId: d.id, ...d.data() }))
  .filter((s) => (s.className || '').includes('Class 9'))
  .sort((a, b) => (a.rollNo || 0) - (b.rollNo || 0));

if (!students.length) throw new Error('no Class 9 students -- run seed-emulator.mjs first');

const MONTHS = [
  ['October 2026', '2026-10-06'],
  ['November 2026', '2026-11-05'],
  ['December 2026', '2026-12-04'],
];
const METHODS = ['Cash', 'Cash', 'bKash', 'Cash', 'Nagad'];

let receipt = 1;
let collected = 0;
// Two in three pay; the rest are the dues the Dues screen is for.
const payers = students.filter((_, i) => i % 3 !== 2);

for (const [i, s] of payers.entries()) {
  for (const [label, date] of MONTHS.slice(0, (i % 3) + 1)) {
    const lines = [{
      feeHeadId: 'TUITION',
      headName: 'Tuition fee',
      sessionYear: SESSION,
      periodLabel: label,
      grossAmount: AMOUNT.TUITION,
      discountAmount: i % 7 === 0 ? 50 : 0,
      amountPaid: AMOUNT.TUITION - (i % 7 === 0 ? 50 : 0),
    }];
    if (label === 'December 2026' && i % 2 === 0) {
      lines.push({
        feeHeadId: 'EXAM',
        headName: 'Exam fee',
        sessionYear: SESSION,
        periodLabel: 'Annual Exam 2026',
        grossAmount: AMOUNT.EXAM,
        discountAmount: 0,
        amountPaid: AMOUNT.EXAM,
      });
    }
    const total = lines.reduce((t, l) => t + l.amountPaid, 0);
    const receiptNo = `RCPT-${String(receipt).padStart(6, '0')}`;
    await school.collection('payments').doc(receiptNo).set(stamp({
      receiptNo,
      studentId: s.studentId,
      studentName: s.fullName,
      classLabel: `${s.className} - ${s.section}`,
      rollNo: s.rollNo,
      paymentDate: date,
      totalAmount: total,
      method: METHODS[i % METHODS.length],
      remarks: null,
      lines,
      sessionYears: [SESSION],
      createdBy: BY,
    }));
    receipt += 1;
    collected += total;
  }
}
await school.collection('counters').doc('receipts').set({ next: receipt }, { merge: true });
console.log(`payments: ${receipt - 1} receipts, ${collected} taka collected, `
  + `${students.length - payers.length} students left owing`);

// -------------------------------------------------------------- expenses
const EHEADS = [
  { headCode: 'SALARY', headName: 'Staff salary', sortOrder: 1 },
  { headCode: 'ELECTRICITY', headName: 'Electricity bill', sortOrder: 2 },
  { headCode: 'REPAIR', headName: 'Repairs and maintenance', sortOrder: 3 },
  { headCode: 'STATIONERY', headName: 'Stationery and printing', sortOrder: 4 },
];
for (const h of EHEADS) {
  await school.collection('expenseHeads').doc(h.headCode).set(
    stamp({ expenseHeadId: h.headCode, ...h, active: true }), { merge: true },
  );
}

const VOUCHERS = [
  ['SALARY', 'Staff salary', 48500, '2026-10-02', 'Teaching staff'],
  ['ELECTRICITY', 'Electricity bill', 3240, '2026-10-11', 'Palli Bidyut'],
  ['STATIONERY', 'Stationery and printing', 1850, '2026-10-19', 'Local press'],
  ['SALARY', 'Staff salary', 48500, '2026-11-02', 'Teaching staff'],
  ['REPAIR', 'Repairs and maintenance', 6700, '2026-11-14', 'Bench repair'],
  ['ELECTRICITY', 'Electricity bill', 2980, '2026-11-12', 'Palli Bidyut'],
  ['SALARY', 'Staff salary', 48500, '2026-12-02', 'Teaching staff'],
  ['STATIONERY', 'Stationery and printing', 4300, '2026-12-05', 'Exam papers'],
  ['ELECTRICITY', 'Electricity bill', 3110, '2026-12-09', 'Palli Bidyut'],
];
let voucher = 1;
let spent = 0;
for (const [headId, headName, amount, expenseDate, paidTo] of VOUCHERS) {
  const voucherNo = `EXP-${String(voucher).padStart(6, '0')}`;
  await school.collection('expenses').doc(voucherNo).set(stamp({
    voucherNo, expenseHeadId: headId, headName, amount, expenseDate,
    paidTo, method: 'Cash', enteredBy: BY,
  }));
  voucher += 1;
  spent += amount;
}
await school.collection('counters').doc('vouchers').set({ next: voucher }, { merge: true });
console.log(`expenses: ${voucher - 1} vouchers, ${spent} taka spent`);

// --------------------------------------------------------------- notices
const NOTICES = [
  {
    noticeId: 'annual-result',
    title: 'Annual Exam 2026 — result publication',
    body: 'The Annual Exam 2026 results will be published on this page. Open '
      + '"Find my result" and give the class, the roll number and the date of birth.',
    date: '2026-12-08',
    pinned: true,
  },
  {
    noticeId: 'winter-hours',
    title: 'Winter class hours',
    body: 'From 15 December the school will run from 10:00 AM to 3:30 PM. '
      + 'The assembly stays at 10:00 AM.',
    date: '2026-12-05',
    pinned: false,
  },
  {
    noticeId: 'fee-december',
    title: 'December tuition fee',
    body: 'December tuition fee is being collected at the office until the 20th. '
      + 'Please bring the student ID card.',
    date: '2026-12-01',
    pinned: false,
  },
];
for (const n of NOTICES) {
  const { noticeId, ...rest } = n;
  await school.collection('publicNotices').doc(noticeId).set(stamp(rest), { merge: true });
}
console.log(`notices: ${NOTICES.length}`);
console.log('\ndone — emulator only, no real school data involved.');
