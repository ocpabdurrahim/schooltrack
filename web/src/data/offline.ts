import type { FirebaseError } from 'firebase/app';
import type { StudentDetail } from './people';
import type { ClassRow, StudentInput } from './admin';
import { formatClassLabel } from './attendance';
import type { Payment, PaymentLine, PaymentStatus } from './fees';
import { SCHOOL_ID } from '../firebase';

const schoolId = () => SCHOOL_ID;

export type OfflineOpType =
  | 'COLLECT_PAYMENT'
  | 'MARK_RECEIPT_PAID'
  | 'CREATE_STUDENT';

export type OfflineOp = {
  id: string;
  schoolId: string;
  type: OfflineOpType;
  label: string;
  createdAtMs: number;
  payload: unknown;
};

export type CollectPaymentPayload = {
  studentId: string;
  studentName: string;
  className: string;
  section: string;
  rollNo: number;
  lines: PaymentLine[];
  method: string;
  paymentDate: string;
  remarks?: string;
  createdBy: string;
  status: PaymentStatus;
};

export type MarkReceiptPaidPayload = {
  receiptNo: string;
  method: string;
  paymentDate: string;
  remarks?: string;
  paidBy: string;
};

export type CreateStudentPayload = {
  input: StudentInput;
  classes: ClassRow[];
  photoDataUrl?: string;
  photoBy?: string;
};

export type OfflineSnapshot = {
  isOnline: boolean;
  isSyncing: boolean;
  pendingOps: OfflineOp[];
  firestorePending: number;
  lastError: string | null;
};

const STORAGE_KEY = 'schooltrack.offline.outbox';
const listeners = new Set<() => void>();

let seq = 0;
let initialized = false;
let syncing = false;
let firestorePending = 0;
let lastError: string | null = null;
let online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
let allOps: OfflineOp[] = [];
let activeSync: Promise<boolean> | null = null;
let cachedSnapshot: OfflineSnapshot | null = null;

function notify() {
  cachedSnapshot = null;
  for (const fn of listeners) fn();
}

export function encodeOps(ops: OfflineOp[]): string {
  return JSON.stringify(ops);
}

export function decodeOps(raw: string | null | undefined): OfflineOp[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineOp =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.schoolId === 'string' &&
        (item.type === 'COLLECT_PAYMENT' ||
          item.type === 'MARK_RECEIPT_PAID' ||
          item.type === 'CREATE_STUDENT') &&
        typeof item.label === 'string' &&
        typeof item.createdAtMs === 'number' &&
        item.payload !== undefined,
    );
  } catch {
    return [];
  }
}

function loadFromStorage() {
  if (typeof localStorage === 'undefined') return;
  allOps = decodeOps(localStorage.getItem(STORAGE_KEY));
}

function saveToStorage() {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, encodeOps(allOps));
    } catch {
      // Storage quota full — keep in-memory queue intact for current session.
    }
  }
  notify();
}

export function ensureOfflineInit() {
  if (initialized) return;
  initialized = true;
  loadFromStorage();
  if (typeof window !== 'undefined') {
    const handleOnline = () => {
      online = true;
      notify();
      void syncOfflineQueue();
    };
    const handleOffline = () => {
      online = false;
      notify();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', () => {
      if (navigator.onLine !== false && !online) {
        online = true;
        notify();
      }
      if (online && pendingOpsForCurrentSchool().length > 0) {
        void syncOfflineQueue();
      }
    });
  }
  if (online && pendingOpsForCurrentSchool().length > 0) {
    void syncOfflineQueue();
  }
}

function pendingOpsForCurrentSchool(): OfflineOp[] {
  const sid = schoolId();
  return allOps.filter((op) => op.schoolId === sid);
}

export function currentlyOnline(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    online = false;
  }
  return online;
}

export function isNetworkError(err: unknown): boolean {
  if (!currentlyOnline()) return true;
  const code = (err as FirebaseError | undefined)?.code ?? '';
  if (code === 'unavailable' || code === 'deadline-exceeded') return true;
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    msg.includes('offline') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('failed to fetch')
  );
}

/**
 * Awaits a non-transactional Firestore write safely offline: returns cleanly
 * when offline (Firestore persistence already stored it in IndexedDB) while
 * still counting pending writes until Firestore acknowledges them.
 */
export async function awaitQueuedWrite(
  writePromise: Promise<unknown>,
  timeoutMs = 2500,
): Promise<void> {
  ensureOfflineInit();
  firestorePending += 1;
  notify();

  let settled = false;
  const tracked = writePromise.then(
    () => {
      if (!settled) {
        settled = true;
        firestorePending = Math.max(0, firestorePending - 1);
        notify();
      }
    },
    (err) => {
      if (!settled) {
        settled = true;
        firestorePending = Math.max(0, firestorePending - 1);
        notify();
      }
      throw err;
    },
  );

  if (!currentlyOnline()) {
    // Prevent unhandled rejection if a server rule denies after reconnect.
    tracked.catch(() => {});
    return;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      tracked,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } catch (err) {
    if (!isNetworkError(err)) throw err;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function toPreviewPayment(id: string, p: CollectPaymentPayload): Payment {
  const isUnpaid = p.status === 'UNPAID';
  const billed = Math.round(
    p.lines.reduce((sum, l) => sum + (Number(l.amountPaid) || 0), 0) * 100,
  ) / 100;
  const lines: PaymentLine[] = isUnpaid
    ? p.lines.map((l) => ({
        feeHeadId: l.feeHeadId,
        headName: l.headName,
        sessionYear: l.sessionYear,
        periodLabel: l.periodLabel,
        grossAmount: Number(l.grossAmount) || 0,
        discountAmount: 0,
        amountPaid: 0,
        billedAmount: Number(l.amountPaid) || 0,
        pendingDiscount: Number(l.discountAmount) || 0,
      }))
    : p.lines;
  return {
    receiptNo: id,
    studentId: p.studentId,
    studentName: p.studentName,
    classLabel: formatClassLabel(p.className, p.section),
    rollNo: p.rollNo,
    paymentDate: p.paymentDate,
    totalAmount: isUnpaid ? 0 : billed,
    method: p.method,
    remarks: p.remarks,
    lines,
    createdBy: p.createdBy,
    status: isUnpaid ? 'UNPAID' : 'PAID',
    ...(isUnpaid ? { billedTotal: billed } : {}),
  };
}

export function enqueueCollectPayment(input: {
  student: StudentDetail;
  lines: PaymentLine[];
  method: string;
  paymentDate: string;
  remarks?: string;
  createdBy: string;
  status: PaymentStatus;
}): string {
  ensureOfflineInit();
  const ts = Date.now();
  const id = `OFFLINE-${ts}-${++seq}`;
  const billed = Math.round(
    input.lines.reduce((t, l) => t + (Number(l.amountPaid) || 0), 0) * 100,
  ) / 100;
  const kind = input.status === 'UNPAID' ? 'Challan' : 'Fee receipt';
  const payload: CollectPaymentPayload = {
    studentId: input.student.studentId,
    studentName: input.student.fullName,
    className: input.student.className,
    section: input.student.section,
    rollNo: input.student.rollNo,
    lines: input.lines,
    method: input.method,
    paymentDate: input.paymentDate,
    remarks: input.remarks?.trim() || undefined,
    createdBy: input.createdBy,
    status: input.status,
  };
  allOps.push({
    id,
    schoolId: schoolId(),
    type: 'COLLECT_PAYMENT',
    label: `${kind} • ${input.student.fullName} (৳${Math.round(billed)})`,
    createdAtMs: ts,
    payload,
  });
  saveToStorage();
  return id;
}

export function markOfflineChallanPaid(input: {
  receiptNo: string;
  method: string;
  paymentDate: string;
  remarks?: string;
  paidBy: string;
}): Payment | null {
  ensureOfflineInit();
  const idx = allOps.findIndex(
    (op) => op.id === input.receiptNo && op.type === 'COLLECT_PAYMENT',
  );
  if (idx < 0) return null;
  const cur = allOps[idx];
  const p = cur.payload as CollectPaymentPayload;
  const updated: CollectPaymentPayload = {
    ...p,
    status: 'PAID',
    method: input.method,
    paymentDate: input.paymentDate,
    remarks: input.remarks?.trim() || p.remarks,
    createdBy: input.paidBy || p.createdBy,
  };
  const total = Math.round(
    updated.lines.reduce((s, l) => s + (Number(l.amountPaid) || 0), 0),
  );
  allOps[idx] = {
    ...cur,
    label: `Fee receipt • ${updated.studentName} (৳${total})`,
    payload: updated,
  };
  saveToStorage();
  return toPreviewPayment(input.receiptNo, updated);
}

export function enqueueMarkReceiptPaid(input: MarkReceiptPaidPayload): void {
  ensureOfflineInit();
  const sid = schoolId();
  allOps = allOps.filter(
    (op) =>
      !(
        op.schoolId === sid &&
        op.type === 'MARK_RECEIPT_PAID' &&
        (op.payload as MarkReceiptPaidPayload).receiptNo === input.receiptNo
      ),
  );
  const ts = Date.now();
  allOps.push({
    id: `OFFLINE-PAY-${ts}-${++seq}`,
    schoolId: sid,
    type: 'MARK_RECEIPT_PAID',
    label: `Mark paid • ${input.receiptNo}`,
    createdAtMs: ts,
    payload: input,
  });
  saveToStorage();
}

export function pendingMarkPaidFor(receiptNo: string): MarkReceiptPaidPayload | null {
  ensureOfflineInit();
  const sid = schoolId();
  const op = allOps.find(
    (o) =>
      o.schoolId === sid &&
      o.type === 'MARK_RECEIPT_PAID' &&
      (o.payload as MarkReceiptPaidPayload).receiptNo === receiptNo,
  );
  return op ? (op.payload as MarkReceiptPaidPayload) : null;
}

export function getOfflinePaymentPreview(receiptNo: string): Payment | null {
  ensureOfflineInit();
  if (!receiptNo.startsWith('OFFLINE-')) return null;
  const op = allOps.find(
    (o) => o.id === receiptNo && o.type === 'COLLECT_PAYMENT',
  );
  return op ? toPreviewPayment(op.id, op.payload as CollectPaymentPayload) : null;
}

export function offlinePaymentsForStudent(studentId: string): Payment[] {
  ensureOfflineInit();
  const sid = schoolId();
  return allOps
    .filter(
      (op) =>
        op.schoolId === sid &&
        op.type === 'COLLECT_PAYMENT' &&
        (op.payload as CollectPaymentPayload).studentId === studentId,
    )
    .map((op) => toPreviewPayment(op.id, op.payload as CollectPaymentPayload));
}

export function enqueueCreateStudent(
  input: StudentInput,
  classes: ClassRow[],
): string {
  ensureOfflineInit();
  const ts = Date.now();
  const id = `OFFLINE-STU-${ts}-${++seq}`;
  allOps.push({
    id,
    schoolId: schoolId(),
    type: 'CREATE_STUDENT',
    label: `New student • ${input.fullName.trim()}`,
    createdAtMs: ts,
    payload: { input, classes } satisfies CreateStudentPayload,
  });
  saveToStorage();
  return id;
}

export function attachPendingStudentPhoto(
  tempId: string,
  photoDataUrl: string,
  photoBy: string,
): void {
  ensureOfflineInit();
  const idx = allOps.findIndex(
    (op) => op.id === tempId && op.type === 'CREATE_STUDENT',
  );
  if (idx < 0) return;
  const p = allOps[idx].payload as CreateStudentPayload;
  allOps[idx] = {
    ...allOps[idx],
    payload: { ...p, photoDataUrl, photoBy },
  };
  saveToStorage();
}

export function removeOfflineOp(id: string): void {
  ensureOfflineInit();
  allOps = allOps.filter((op) => op.id !== id);
  saveToStorage();
}

export function clearOfflineError(): void {
  lastError = null;
  notify();
}

export function getOfflineSnapshot(): OfflineSnapshot {
  ensureOfflineInit();
  if (!cachedSnapshot) {
    cachedSnapshot = {
      isOnline: online,
      isSyncing: syncing,
      pendingOps: pendingOpsForCurrentSchool(),
      firestorePending,
      lastError,
    };
  }
  return cachedSnapshot;
}

export function subscribeOfflineState(listener: () => void): () => void {
  ensureOfflineInit();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function syncOfflineQueue(): Promise<boolean> {
  ensureOfflineInit();
  if (activeSync) return activeSync;
  activeSync = (async () => {
    if (!currentlyOnline()) return false;
    const queue = pendingOpsForCurrentSchool();
    if (queue.length === 0) return true;

    syncing = true;
    lastError = null;
    notify();

    let ok = true;
    try {
      const [{ collectPaymentOnServer, markReceiptPaidOnServer }, { saveStudentOnServer }, { saveStudentPhoto }] =
        await Promise.all([
          import('./fees'),
          import('./admin'),
          import('./photos'),
        ]);

      for (const op of queue) {
        if (!currentlyOnline()) {
          ok = false;
          break;
        }
        try {
          if (op.type === 'COLLECT_PAYMENT') {
            const p = op.payload as CollectPaymentPayload;
            await collectPaymentOnServer({
              student: {
                studentId: p.studentId,
                fullName: p.studentName,
                className: p.className,
                section: p.section,
                rollNo: p.rollNo,
              } as StudentDetail,
              lines: p.lines,
              method: p.method,
              paymentDate: p.paymentDate,
              remarks: p.remarks,
              createdBy: p.createdBy,
              status: p.status,
            });
          } else if (op.type === 'MARK_RECEIPT_PAID') {
            const p = op.payload as MarkReceiptPaidPayload;
            try {
              await markReceiptPaidOnServer(p);
            } catch (err) {
              const msg = err instanceof Error ? err.message : '';
              if (!msg.includes('already paid') && !msg.includes('not found')) {
                throw err;
              }
            }
          } else if (op.type === 'CREATE_STUDENT') {
            const p = op.payload as CreateStudentPayload;
            const realId = await saveStudentOnServer(p.input, p.classes);
            if (p.photoDataUrl) {
              await saveStudentPhoto(realId, p.photoDataUrl, p.photoBy ?? '').catch(() => {});
            }
          }
          removeOfflineOp(op.id);
        } catch (err) {
          if (isNetworkError(err)) {
            ok = false;
            break;
          }
          lastError = `${op.label}: ${err instanceof Error ? err.message : 'Sync failed'}`;
          ok = false;
          break;
        }
      }
    } finally {
      syncing = false;
      activeSync = null;
      notify();
    }
    return ok;
  })();
  return activeSync;
}
