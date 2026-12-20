#!/usr/bin/env node
/**
 * Imports Class 9 (2026) fee privileges, Admission Date, New Admission status,
 * Absence Fine days, and 120 payment transactions from the Google Sheet export
 * into Firestore (schools/matkhola).
 *
 *   node import-class9-fees.mjs --file <dump.json>                   # dry run
 *   node import-class9-fees.mjs --file <dump.json> --commit          # initial commit
 *   node import-class9-fees.mjs --file <dump.json> --replace --commit # replace prior import cleanly
 */
import { applicationDefault, cert, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHOOL_ID = 'matkhola';
const SESSION_YEAR = '2026';
const DEFAULT_DUMP = 'C:\\Users\\Masum\\.gemini\\antigravity\\brain\\8df61286-bbf9-4268-bc14-6b582b64d86f\\scratch\\sheet_dump_new.json';

const args = process.argv.slice(2);
const COMMIT = args.includes('--commit');
const FORCE = args.includes('--force');
const REPLACE = args.includes('--replace');
const FILE = (() => {
  const i = args.indexOf('--file');
  return i === -1 ? DEFAULT_DUMP : args[i + 1];
})();

const credPath = join(HERE, 'serviceAccount.json');
initializeApp({
  credential: existsSync(credPath)
    ? cert(JSON.parse(readFileSync(credPath, 'utf8')))
    : applicationDefault(),
});
const db = getFirestore();
const school = db.collection('schools').doc(SCHOOL_ID);

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MON_MAP = Object.fromEntries(MONTHS.map((m, i) => [m.toLowerCase(), i + 1]));

const round2 = (n) => Math.round(n * 100) / 100;

function normalPrivilege(raw) {
  const key = (raw ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!key || ['general', 'regular', 'normal', 'none', 'nil', 'full'].includes(key)) return 'General';
  if (['scholarship', 'scholar', 'stipend', 'britti'].includes(key)) return 'Scholarship';
  if (['donor', 'donorfamily', 'donors', 'free', 'notuition', 'notuitionfee'].includes(key)) return 'Donor family';
  if (['half', 'halffee', 'halffree', 'halfee', 'halffeesiblings', 'halffeesiblinings'].includes(key)) return 'Half fee';
  return raw.trim();
}

function parseSheetDate(raw) {
  const s = (raw ?? '').trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return s;
  const mNamed = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(s);
  if (mNamed) {
    const day = Number(mNamed[1]);
    const mon = MON_MAP[mNamed[2].toLowerCase()];
    let yr = Number(mNamed[3]);
    if (yr === 220) yr = 2026; // Roll 76 typo '23-Jun-0220' -> 2026-06-23
    if (mon && day >= 1 && day <= 31) {
      return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const mSlash = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
  if (mSlash) {
    const mon = Number(mSlash[1]);
    const day = Number(mSlash[2]);
    let yr = Number(mSlash[3]);
    if (yr < 100) yr += 2000;
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
      return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  throw new Error(`Unreadable date: "${raw}"`);
}

function parseSheetDump(path) {
  const raw = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  const parts = raw.split(/^--- (.+?) ---\s*$/m);
  const out = {};
  for (let i = 1; i < parts.length; i += 2) {
    out[parts[i].trim()] = JSON.parse(parts[i + 1].trim() || '[]');
  }
  return out;
}

function tuitionStartMonthIndex(admissionDate) {
  const clean = (admissionDate ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return 0;
  const yr = clean.slice(0, 4);
  if (yr < SESSION_YEAR) return 0;
  if (yr > SESSION_YEAR) return 12;
  return Math.max(0, Math.min(11, Number(clean.slice(5, 7)) - 1));
}

function buildHeadTargets(priv, newAdmission, admissionDate, headNames) {
  const tuitionRate = priv === 'Scholarship' || priv === 'Donor family' ? 0 : priv === 'Half fee' ? 100 : 200;
  const targets = [
    { feeHeadId: 'SESSION', headName: headNames.get('SESSION') || 'Session fee', periodLabel: `SESSION-${SESSION_YEAR}`, cap: 1000 },
    { feeHeadId: 'REGISTRATION', headName: headNames.get('REGISTRATION') || 'Registration Fee', periodLabel: `SESSION-${SESSION_YEAR}`, cap: 500 },
    { feeHeadId: 'RED_CRESCENT', headName: headNames.get('RED_CRESCENT') || 'Red Crescent', periodLabel: `SESSION-${SESSION_YEAR}`, cap: 50 },
    { feeHeadId: 'RECEIPT_BOOK_PRICE', headName: headNames.get('RECEIPT_BOOK_PRICE') || 'RECEIPT BOOK PRICE', periodLabel: `SESSION-${SESSION_YEAR}`, cap: 20 },
  ];
  if (newAdmission) {
    targets.push({ feeHeadId: 'ADMISSION', headName: headNames.get('ADMISSION') || 'Admission fee', periodLabel: `SESSION-${SESSION_YEAR}`, cap: 500 });
  }
  targets.push(
    { feeHeadId: 'EXAM', headName: headNames.get('EXAM') || 'Exam Fee', periodLabel: `HALF_YEARLY_EXAM-${SESSION_YEAR}`, cap: 600 },
    { feeHeadId: 'EXAM', headName: headNames.get('EXAM') || 'Exam Fee', periodLabel: `ANNUAL_EXAM-${SESSION_YEAR}`, cap: 600 },
  );
  for (let m = 0; m < 12; m++) {
    targets.push({ feeHeadId: 'LABFEE', headName: headNames.get('LABFEE') || 'Lab Fee', periodLabel: `${MONTHS[m]}-${SESSION_YEAR}`, cap: 20 });
  }
  if (tuitionRate > 0) {
    const startM = tuitionStartMonthIndex(admissionDate);
    for (let m = startM; m < 12; m++) {
      targets.push({ feeHeadId: 'TUITION', headName: headNames.get('TUITION') || 'Tuition fee', periodLabel: `${MONTHS[m]}-${SESSION_YEAR}`, cap: tuitionRate });
    }
  }
  return targets;
}

async function main() {
  const sheets = parseSheetDump(FILE);
  const siRows = (sheets.StudentInfo ?? []).slice(1).filter((r) => String(r[0] ?? '').trim() && String(r[1] ?? '').trim());
  const absRows = (sheets['Absence Fine'] ?? []).slice(1).filter((r) => /^\d+$/.test(String(r[0] ?? '').trim()));
  const afRows = (sheets['All Fees'] ?? []).slice(1).filter((r) => /^\d+$/.test(String(r[0] ?? '').trim()));
  const frCatByRoll = new Map();
  for (const r of (sheets['Fee Report'] ?? [])) {
    if (r.length >= 4 && /^\d+$/.test(String(r[1] ?? '').trim())) {
      frCatByRoll.set(Number(r[1]), String(r[3] ?? '').trim());
    }
  }

  const [stuSnap, headSnap, existingPaySnap, counterSnap] = await Promise.all([
    school.collection('students').where('className', '==', 'Class 9').get(),
    school.collection('feeHeads').get(),
    school.collection('payments').get(),
    school.collection('counters').doc('receipts').get(),
  ]);

  const headNames = new Map(headSnap.docs.map((d) => [d.id, d.data().headName || d.id]));
  const alreadyImported = existingPaySnap.docs.filter((d) =>
    String(d.data().remarks ?? '').includes('Fee Collection 2026 Class Nine'),
  );
  if (alreadyImported.length > 0 && !FORCE && !REPLACE) {
    console.log(`STOPPED: ${alreadyImported.length} receipts already imported from Fee Collection 2026 Class Nine. Re-run with --replace --commit.`);
    process.exit(1);
  }

  const firestoreByRoll = new Map();
  for (const d of stuSnap.docs) {
    const data = d.data();
    firestoreByRoll.set(Number(data.rollNo), { studentId: d.id, ...data });
  }

  const sheetMetaByRoll = new Map();
  for (const r of siRows) {
    const roll = Number(r[0]);
    const admRaw = String(r[18] ?? '').trim();
    const admissionDate = admRaw ? parseSheetDate(admRaw) : '';
    const frCat = frCatByRoll.get(roll) ?? '';
    const newAdmission = frCat === 'New Admission';
    sheetMetaByRoll.set(roll, {
      name: String(r[1]).trim(),
      priv: normalPrivilege(r[10]),
      admissionDate,
      newAdmission,
    });
  }

  const absenceByRoll = new Map();
  for (const r of absRows) {
    const roll = Number(r[0]);
    const days = Number(r[1]) || 0;
    const finePaidRaw = Number(r[4]) || 0;
    absenceByRoll.set(roll, { days, finePaidRaw });
  }

  const paysByRoll = new Map();
  for (let idx = 0; idx < afRows.length; idx++) {
    const r = afRows[idx];
    const roll = Number(r[0]);
    const date = parseSheetDate(r[1]);
    const amount = round2(Number(String(r[2]).replace(/,/g, '')));
    if (!(amount > 0)) continue;
    const list = paysByRoll.get(roll) ?? [];
    list.push({ idx, date, amount });
    paysByRoll.set(roll, list);
  }

  const missingRolls = [...new Set([...sheetMetaByRoll.keys(), ...absenceByRoll.keys(), ...paysByRoll.keys()])]
    .filter((r) => !firestoreByRoll.has(r));
  if (missingRolls.length) {
    throw new Error(`Missing Class 9 rolls in Firestore: ${missingRolls.join(', ')}`);
  }

  const studentUpdates = [];
  for (const [roll, stu] of firestoreByRoll) {
    const meta = sheetMetaByRoll.get(roll);
    const abs = absenceByRoll.get(roll) ?? { days: 0, finePaidRaw: 0 };
    const nextPriv = meta?.priv || normalPrivilege(stu.privilege);
    const nextAdm = meta?.admissionDate ?? '';
    const nextNewAdm = meta?.newAdmission ?? false;
    const curAdm = stu.admissionDate ?? '';
    const curImported = Number(stu.importedAbsentDays?.[SESSION_YEAR] ?? 0);
    if (
      normalPrivilege(stu.privilege) !== nextPriv ||
      !stu.privilege ||
      curAdm !== nextAdm ||
      stu.newAdmission !== nextNewAdm ||
      curImported !== abs.days
    ) {
      studentUpdates.push({
        studentId: stu.studentId,
        roll,
        fullName: stu.fullName,
        prevPriv: stu.privilege ?? '(unset)',
        nextPriv,
        prevAdm: curAdm,
        nextAdm,
        prevNewAdm: stu.newAdmission,
        nextNewAdm,
        prevAbs: curImported,
        nextAbs: abs.days,
      });
    }
  }

  // Re-use exact RCPT range if replacing prior imported batch without moving counter past 126
  const startCounter = REPLACE && alreadyImported.length > 0
    ? Math.min(...alreadyImported.map((d) => Number(d.id.replace(/\D/g, '')) || 1))
    : (counterSnap.exists ? Number(counterSnap.data().next || 1) : 1);
  let nextReceipt = startCounter;

  const receiptsToCreate = [];
  const skippedGlitch = [];
  let sumTotal = 0;
  let sumFine = 0;
  let sumBase = 0;
  let expectedBaseTotal = 0;
  let expectedFineTotal = 0;

  for (const [roll, stu] of firestoreByRoll) {
    const meta = sheetMetaByRoll.get(roll);
    const abs = absenceByRoll.get(roll) ?? { days: 0, finePaidRaw: 0 };
    const targets = buildHeadTargets(meta.priv, meta.newAdmission, meta.admissionDate, headNames);
    expectedBaseTotal += targets.reduce((t, x) => t + x.cap, 0);
    expectedFineTotal += abs.days * 30;
  }

  for (const roll of [...paysByRoll.keys()].sort((a, b) => a - b)) {
    const stu = firestoreByRoll.get(roll);
    const meta = sheetMetaByRoll.get(roll);
    const priv = meta?.priv || normalPrivilege(stu.privilege);
    const abs = absenceByRoll.get(roll) ?? { days: 0, finePaidRaw: 0 };
    const rollPays = [...paysByRoll.get(roll)].sort((a, b) => a.date.localeCompare(b.date) || a.idx - b.idx);
    const rollPaidSum = round2(rollPays.reduce((t, p) => t + p.amount, 0));

    let fineRemaining = Math.min(abs.finePaidRaw, rollPaidSum);
    if (abs.finePaidRaw > rollPaidSum) {
      skippedGlitch.push({ roll, fullName: stu.fullName, finePaidRaw: abs.finePaidRaw, rollPaidSum });
    }

    const finePerTx = new Array(rollPays.length).fill(0);
    for (let i = rollPays.length - 1; i >= 0 && fineRemaining > 0; i--) {
      const take = round2(Math.min(rollPays[i].amount, fineRemaining));
      finePerTx[i] = take;
      fineRemaining = round2(fineRemaining - take);
    }

    const targets = buildHeadTargets(priv, meta.newAdmission, meta.admissionDate, headNames)
      .map((t) => ({ ...t, rem: t.cap }));
    const fineHeadName = headNames.get('ABSENCE_FINE') || 'Absence Fine';
    const tuitionHeadName = headNames.get('TUITION') || 'Tuition fee';

    for (let i = 0; i < rollPays.length; i++) {
      const p = rollPays[i];
      const fineAmt = finePerTx[i];
      let baseAmt = round2(p.amount - fineAmt);
      const lines = [];

      for (const tgt of targets) {
        if (baseAmt <= 0.001) break;
        if (tgt.rem <= 0.001) continue;
        const take = round2(Math.min(tgt.rem, baseAmt));
        tgt.rem = round2(tgt.rem - take);
        baseAmt = round2(baseAmt - take);
        lines.push({
          feeHeadId: tgt.feeHeadId,
          headName: tgt.headName,
          sessionYear: SESSION_YEAR,
          periodLabel: tgt.periodLabel,
          grossAmount: take,
          discountAmount: 0,
          amountPaid: take,
        });
      }

      if (baseAmt > 0.001) {
        lines.push({
          feeHeadId: 'TUITION',
          headName: tuitionHeadName,
          sessionYear: SESSION_YEAR,
          periodLabel: `SURPLUS-${SESSION_YEAR}`,
          grossAmount: baseAmt,
          discountAmount: 0,
          amountPaid: baseAmt,
        });
      }

      if (fineAmt > 0.001) {
        lines.push({
          feeHeadId: 'ABSENCE_FINE',
          headName: fineHeadName,
          sessionYear: SESSION_YEAR,
          periodLabel: `ABSENCE-${SESSION_YEAR}`,
          grossAmount: fineAmt,
          discountAmount: 0,
          amountPaid: fineAmt,
        });
      }

      const checkSum = round2(lines.reduce((t, l) => t + l.amountPaid, 0));
      if (Math.abs(checkSum - p.amount) > 0.01) {
        throw new Error(`Allocation mismatch for Roll ${roll}: ${checkSum} !== ${p.amount}`);
      }

      const receiptNo = `RCPT-${String(nextReceipt++).padStart(6, '0')}`;
      sumTotal = round2(sumTotal + p.amount);
      sumFine = round2(sumFine + fineAmt);
      sumBase = round2(sumBase + (p.amount - fineAmt));

      receiptsToCreate.push({
        receiptNo,
        studentId: stu.studentId,
        studentName: stu.fullName,
        classLabel: `${stu.className} - ${stu.section}`,
        rollNo: stu.rollNo,
        paymentDate: p.date,
        totalAmount: p.amount,
        method: 'Cash',
        remarks: 'Imported from Fee Collection 2026 Class Nine',
        lines,
        createdBy: 'import@schooltrack',
        status: 'PAID',
        sessionYears: [SESSION_YEAR],
      });
    }
  }

  for (const [roll, abs] of absenceByRoll) {
    if (abs.finePaidRaw > 0 && !paysByRoll.has(roll)) {
      const stu = firestoreByRoll.get(roll);
      skippedGlitch.push({ roll, fullName: stu?.fullName ?? '', finePaidRaw: abs.finePaidRaw, rollPaidSum: 0 });
    }
  }

  const finalCounter = Math.max(
    counterSnap.exists ? Number(counterSnap.data().next || 1) : 1,
    nextReceipt,
  );

  console.log('=== CLASS 9 (2026) SYNC & IMPORT PLAN ===');
  console.log(`Mode: ${COMMIT ? 'COMMIT' : 'DRY RUN'}${REPLACE ? ' (REPLACE PRIOR IMPORT)' : ''}`);
  console.log(`Expected Class 9 Totals -> Base Fee: ৳${expectedBaseTotal.toLocaleString('en-US')} | Fine: ৳${expectedFineTotal.toLocaleString('en-US')} | Total Payable: ৳${(expectedBaseTotal + expectedFineTotal).toLocaleString('en-US')}`);
  console.log(`Student updates: ${studentUpdates.length}`);
  console.log('Privilege changes:', studentUpdates.filter((u) => u.prevPriv !== u.nextPriv).map((u) => `Roll ${u.roll} (${u.fullName}): ${u.prevPriv} -> ${u.nextPriv}`));
  console.log(`Mid-year admissionDates (!= 2026-01-01): ${[...sheetMetaByRoll.entries()].filter(([, m]) => m.admissionDate !== '2026-01-01').map(([r, m]) => `Roll ${r}: ${m.admissionDate || '(blank)'}`).join(', ')}`);
  console.log(`Replacing existing imported receipts: ${REPLACE ? alreadyImported.length : 0}`);
  console.log(`Receipts to write: ${receiptsToCreate.length} (${receiptsToCreate[0]?.receiptNo} .. ${receiptsToCreate.at(-1)?.receiptNo}), counter next -> ${finalCounter}`);
  console.log(`Total Paid: ৳${sumTotal.toLocaleString('en-US')} (Base Paid: ৳${sumBase.toLocaleString('en-US')} + Fine Paid: ৳${sumFine.toLocaleString('en-US')})`);
  console.log('Skipped Fine Paid glitches:', skippedGlitch);

  if (!COMMIT) return;

  const ops = [];
  if (REPLACE) {
    for (const d of alreadyImported) ops.push({ type: 'delete', ref: d.ref });
  }
  for (const u of studentUpdates) {
    ops.push({
      type: 'merge',
      ref: school.collection('students').doc(u.studentId),
      data: {
        privilege: u.nextPriv,
        newAdmission: u.nextNewAdm,
        admissionDate: u.nextAdm ? u.nextAdm : FieldValue.delete(),
        importedAbsentDays: { [SESSION_YEAR]: u.nextAbs },
        updatedAt: FieldValue.serverTimestamp(),
      },
    });
  }
  for (const r of receiptsToCreate) {
    ops.push({
      type: 'set',
      ref: school.collection('payments').doc(r.receiptNo),
      data: { ...r, createdAt: FieldValue.serverTimestamp() },
    });
  }
  ops.push({
    type: 'merge',
    ref: school.collection('counters').doc('receipts'),
    data: { next: finalCounter },
  });

  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + 400)) {
      if (op.type === 'delete') batch.delete(op.ref);
      else if (op.type === 'merge') batch.set(op.ref, op.data, { merge: true });
      else batch.set(op.ref, op.data);
    }
    await batch.commit();
  }
  console.log(`COMMITTED cleanly (${studentUpdates.length} student updates, ${receiptsToCreate.length} receipts).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
