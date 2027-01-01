import { useState, useSyncExternalStore } from 'react';
import { bi, fmtNum, useLang } from '../i18n';
import {
  clearOfflineError,
  getOfflineSnapshot,
  removeOfflineOp,
  subscribeOfflineState,
  syncOfflineQueue,
} from '../data/offline';

export default function OfflineBanner() {
  const snap = useSyncExternalStore(subscribeOfflineState, getOfflineSnapshot);
  const lang = useLang();
  const [expanded, setExpanded] = useState(false);

  const totalPending = snap.pendingOps.length + snap.firestorePending;
  const show = !snap.isOnline || totalPending > 0 || snap.isSyncing || snap.lastError !== null;
  if (!show) return null;

  const toneClass = snap.lastError
    ? 'offline-bar error'
    : !snap.isOnline
      ? 'offline-bar offline'
      : 'offline-bar syncing';

  let headline = '';
  const nStr = fmtNum(totalPending, lang);
  if (snap.lastError) {
    headline = `${bi('Sync error', 'সিঙ্ক ত্রুটি', lang)}: ${snap.lastError}`;
  } else if (!snap.isOnline && totalPending === 0) {
    headline = bi(
      'Offline mode — changes save locally and sync automatically when online.',
      'অফলাইন মোড — তথ্য ফোনে সংরক্ষিত থাকবে এবং অনলাইনে এলে স্বয়ংক্রিয়ভাবে সার্ভারে যাবে।',
      lang,
    );
  } else if (!snap.isOnline) {
    headline = bi(
      `Offline • ${nStr} change(s) saved locally`,
      `অফলাইন • ${nStr}টি পরিবর্তন স্থানীয়ভাবে সংরক্ষিত আছে`,
      lang,
    );
  } else if (snap.isSyncing) {
    const syncCount = fmtNum(Math.max(totalPending, 1), lang);
    headline = bi(
      `Back online • Syncing ${syncCount} change(s)…`,
      `অনলাইনে ফিরেছেন • ${syncCount}টি পরিবর্তন সিঙ্ক হচ্ছে…`,
      lang,
    );
  } else {
    headline = bi(
      `Back online • ${nStr} change(s) waiting to sync`,
      `অনলাইনে ফিরেছেন • ${nStr}টি পরিবর্তন সিঙ্কের অপেক্ষায়`,
      lang,
    );
  }

  return (
    <div className={`${toneClass} no-print`} role="status">
      <div className="offline-bar-row">
        <span className="offline-bar-text">{headline}</span>
        {snap.pendingOps.length > 0 && (
          <button
            type="button"
            className="ghost"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded
              ? `${bi('Hide', 'লুকান', lang)} (${fmtNum(snap.pendingOps.length, lang)})`
              : `${bi('Queue', 'অপেক্ষমাণ', lang)} (${fmtNum(snap.pendingOps.length, lang)})`}
          </button>
        )}
        {snap.isOnline && !snap.isSyncing && snap.pendingOps.length > 0 && (
          <button type="button" onClick={() => void syncOfflineQueue()}>
            {bi('Sync now', 'সিঙ্ক করুন', lang)}
          </button>
        )}
        {snap.lastError && (
          <button type="button" className="ghost" onClick={() => clearOfflineError()}>
            {bi('Dismiss', 'বন্ধ', lang)}
          </button>
        )}
      </div>
      {expanded && snap.pendingOps.length > 0 && (
        <ul className="offline-bar-list">
          {snap.pendingOps.map((op) => (
            <li key={op.id}>
              <span>{op.label}</span>
              <button
                type="button"
                className="ghost"
                onClick={() => removeOfflineOp(op.id)}
              >
                {bi('Remove', 'মুছুন', lang)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
