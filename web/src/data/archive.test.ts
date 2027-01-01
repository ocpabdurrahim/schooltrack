import { describe, expect, it } from 'vitest';
import type { ClassRow } from './admin';
import type { ResultRow } from './exams';
import type { Payment } from './fees';
import type { StudentDetail } from './people';
import {
  archiveStudentsForSession,
  availableSessionYears,
  defaultArchiveSession,
  previousSessionYears,
  sessionReceiptsForYear,
} from './archive';

const cls = (classId: string, className: string, section: string, sortOrder: number): ClassRow => ({
  classId,
  className,
  section,
  displayName: `${className} - ${section}`,
  sortOrder,
  active: true,
});

const stu = (
  studentId: string,
  rollNo: number,
  classId: string,
  className: string,
  status: 'A' | 'I' = 'A',
): StudentDetail => ({
  studentId,
  fullName: `Student ${studentId}`,
  rollNo,
  classId,
  className,
  section: 'A',
  status,
});

const mark = (studentId: string, classId: string, rollNo: number): ResultRow => ({
  examId: 'ex2026',
  studentId,
  subjectId: 'BAN1',
  subjectName: 'Bangla',
  marks: 80,
  absent: false,
  classId,
  rollNo,
  fullMarks: 100,
  isOptional: false,
});

describe('session archive helpers', () => {
  it('collects and orders available session years newest first and prefers previous completed session', () => {
    const years = availableSessionYears({
      sessionLabel: '2027',
      exams: [{ examYear: '2025' }, { examYear: '2026' }],
      structure: [{ sessionYear: '2026' }],
      payments: [{ lines: [{ feeHeadId: 't', headName: 'Tuition', sessionYear: '2024', periodLabel: 'Jan', grossAmount: 500, discountAmount: 0, amountPaid: 500 }] }],
      currentYear: '2026',
    });
    expect(years).toEqual(['2027', '2026', '2025', '2024']);
    expect(defaultArchiveSession(years, '2027')).toBe('2026');
    expect(defaultArchiveSession(['2026'], '2026')).toBe('2026');
  });

  it('reconstructs only students from the chosen session under their session class and roll', () => {
    const classes = [
      cls('c8a', 'Class 8', 'A', 8),
      cls('c9a', 'Class 9', 'A', 9),
      cls('c10a', 'Class 10', 'A', 10),
    ];
    const promoted = stu('s1', 1, 'c9a', 'Class 9', 'A'); // sat Class 8 in 2026 as roll 5
    const pending = stu('s2', 12, 'c8a', 'Class 8', 'I'); // pending after 2026
    const paidOnly = stu('s3', 2, 'c10a', 'Class 10', 'A'); // only has 2026 payment
    const new2027 = stu('s4', 1, 'c8a', 'Class 8', 'A'); // admitted in 2027 only

    const got = archiveStudentsForSession({
      sessionYear: '2026',
      isCurrentSession: false,
      allStudents: [promoted, pending, paidOnly, new2027],
      classes,
      sessionMarks: [mark('s1', 'c8a', 5)],
      attendanceClassByStudent: new Map([['s2', 'c8a']]),
      sessionPayments: [{
        receiptNo: 'R-1',
        studentId: 's3',
        studentName: 'Student s3',
        classLabel: 'Class 9 - A',
        rollNo: 8,
        paymentDate: '2026-03-01',
        totalAmount: 600,
        method: 'CASH',
        lines: [{
          feeHeadId: 'tuition',
          headName: 'Tuition',
          sessionYear: '2026',
          periodLabel: 'Mar 2026',
          grossAmount: 600,
          discountAmount: 0,
          amountPaid: 600,
        }],
        createdBy: 'admin@test',
      }],
    });

    expect(got.map((s) => `${s.studentId}:${s.className}:${s.rollNo}`)).toEqual([
      's1:Class 8:5',
      's2:Class 8:12',
      's3:Class 9:8',
    ]);
    expect(got.every((s) => s.session === '2026')).toBe(true);
  });

  it('excludes future-session (2027) students from 2026 archive even if currentSession is 2026 or attendance exists', () => {
    const classes = [cls('c6a', 'Class 6', 'A', 6)];
    const y2026: StudentDetail = {
      ...stu('s26', 1, 'c6a', 'Class 6', 'A'),
      session: '2026',
    };
    const explicit2027: StudentDetail = {
      ...stu('s27a', 2, 'c6a', 'Class 6', 'A'),
      session: '2027',
      newAdmission: false,
    };
    const admitted2027: StudentDetail = {
      ...stu('s27b', 3, 'c6a', 'Class 6', 'A'),
      admissionDate: '2027-01-05',
      newAdmission: false,
    };

    const in2026 = archiveStudentsForSession({
      sessionYear: '2026',
      isCurrentSession: true,
      allStudents: [y2026, explicit2027, admitted2027],
      classes,
      attendanceClassByStudent: new Map([['s27a', 'c6a']]),
      sessionMarks: [{ ...mark('s27a', 'c6a', 2), marks: null, absent: false }],
    });
    expect(in2026.map((s) => s.studentId)).toEqual(['s26']);

    const in2027 = archiveStudentsForSession({
      sessionYear: '2027',
      isCurrentSession: false,
      allStudents: [y2026, explicit2027, admitted2027],
      classes,
    });
    expect(in2027.map((s) => s.studentId)).toEqual(['s27a']);

    expect(availableSessionYears({
      students: [y2026, explicit2027],
      currentYear: '2026',
    })).toEqual(['2027', '2026']);
  });

  it('filters multi-session receipts strictly to the selected session year lines', () => {
    const payment: Payment = {
      receiptNo: 'R-20',
      studentId: 's1',
      studentName: 'Student 1',
      classLabel: 'Class 8 - A',
      rollNo: 5,
      paymentDate: '2026-12-20',
      totalAmount: 1500,
      method: 'CASH',
      lines: [
        { feeHeadId: 't', headName: 'Tuition', sessionYear: '2026', periodLabel: 'Dec 2026', grossAmount: 500, discountAmount: 0, amountPaid: 500 },
        { feeHeadId: 'a', headName: 'Admission', sessionYear: '2027', periodLabel: '2027', grossAmount: 1000, discountAmount: 0, amountPaid: 1000 },
      ],
      createdBy: 'admin@test',
    };
    const r2026 = sessionReceiptsForYear([payment], '2026');
    expect(r2026).toHaveLength(1);
    expect(r2026[0].sessionPaid).toBe(500);
    expect(r2026[0].lineSummary).toBe('Dec 2026');
  });

  it('previousSessionYears returns only sessions before currentSessionYear when present', () => {
    expect(previousSessionYears(['2027', '2026', '2025'], '2027')).toEqual(['2026', '2025']);
    expect(previousSessionYears(['2026'], '2026')).toEqual(['2026']);
  });
});
