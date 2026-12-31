import { useState, useSyncExternalStore } from 'react';
import {
  clearOfflineError,
  getOfflineSnapshot,
  removeOfflineOp,
  subscribeOfflineState,
  syncOfflineQueue,
} from '../data/offline';

export default function OfflineBanner() {
  const snap = useSyncExternalStore(subscribeOfflineState, getOfflineSnapshot);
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
  if (snap.lastError) {
    headline = `Sync error: ${snap.lastError}`;
  } else if (!snap.isOnline && totalPending === 0) {
    headline = 'Offline mode — changes save locally and sync automatically when online.';
  } else if (!snap.isOnline) {
    headline = `Offline • ${totalPending} change(s) saved locally`;
  } else if (snap.isSyncing) {
    headline = `Back online • Syncing ${Math.max(totalPending, 1)} change(s)…`;
  } else {
    headline = `Back online • ${totalPending} change(s) waiting to sync`;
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
            {expanded ? `Hide (${snap.pendingOps.length})` : `Queue (${snap.pendingOps.length})`}
          </button>
        )}
        {snap.isOnline && !snap.isSyncing && snap.pendingOps.length > 0 && (
          <button type="button" onClick={() => void syncOfflineQueue()}>
            Sync now
          </button>
        )}
        {snap.lastError && (
          <button type="button" className="ghost" onClick={() => clearOfflineError()}>
            Dismiss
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
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
