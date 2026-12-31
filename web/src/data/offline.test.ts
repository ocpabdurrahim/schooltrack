import { describe, expect, it } from 'vitest';
import {
  decodeOps,
  encodeOps,
  toPreviewPayment,
  type CollectPaymentPayload,
  type OfflineOp,
} from './offline';

describe('offline outbox helpers', () => {
  it('round-trips queued operations in FIFO order and ignores invalid JSON', () => {
    const ops: OfflineOp[] = [
      {
        id: 'OFFLINE-1',
        schoolId: 'matkhola',
        type: 'COLLECT_PAYMENT',
        label: 'Fee receipt • Rahim (৳500)',
        createdAtMs: 1700000000000,
        payload: { studentId: 'STU-1' },
      },
      {
        id: 'OFFLINE-2',
        schoolId: 'matkhola',
        type: 'CREATE_STUDENT',
        label: 'New student • Karim',
        createdAtMs: 1700000005000,
        payload: { input: { fullName: 'Karim' }, classes: [] },
      },
    ];

    expect(decodeOps(encodeOps(ops))).toEqual(ops);
    expect(decodeOps(null)).toEqual([]);
    expect(decodeOps('{bad json')).toEqual([]);
  });

  it('builds UNPAID challan previews matching server receipt structure', () => {
    const payload: CollectPaymentPayload = {
      studentId: 'STU-7',
      studentName: 'Ayesha',
      className: 'Grade 8',
      section: 'A',
      rollNo: 3,
      lines: [
        {
          feeHeadId: 'FH-1',
          headName: 'Tuition',
          sessionYear: '2027',
          periodLabel: 'January',
          grossAmount: 400,
          discountAmount: 100,
          amountPaid: 300,
        },
      ],
      method: 'Cash',
      paymentDate: '2027-01-10',
      createdBy: 'teacher@school.edu',
      status: 'UNPAID',
    };

    const preview = toPreviewPayment('OFFLINE-99', payload);
    expect(preview.status).toBe('UNPAID');
    expect(preview.totalAmount).toBe(0);
    expect(preview.billedTotal).toBe(300);
    expect(preview.lines[0].billedAmount).toBe(300);
    expect(preview.lines[0].pendingDiscount).toBe(100);
  });
});
