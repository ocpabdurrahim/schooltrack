import type React from 'react';

/**
 * Prevents moving the cursor out of a mark input while it holds an invalid
 * value (negative, non-numeric, or above max). Used by Enter/Tab keydown and
 * blur-into-another-mark-field guards across MarkEntry, QuickBySubject, and
 * QuickByStudent.
 */
export function blockInvalidMoveOnKeyDown(
  ev: React.KeyboardEvent<HTMLInputElement>,
  err: string | null,
  onInvalid: (msg: string) => void,
): boolean {
  if (err === null) return false;
  if (ev.key !== 'Enter' && ev.key !== 'Tab') return false;
  ev.preventDefault();
  ev.currentTarget.focus();
  ev.currentTarget.select();
  onInvalid(err);
  return true;
}

export function blockInvalidMoveOnBlur(
  ev: React.FocusEvent<HTMLInputElement>,
  err: string | null,
  onInvalid: (msg: string) => void,
): void {
  if (err === null) return;
  const target = ev.relatedTarget;
  if (!(target instanceof HTMLElement) || target.dataset.markField !== '1') return;
  const el = ev.currentTarget;
  onInvalid(err);
  requestAnimationFrame(() => {
    el.focus();
    el.select();
  });
}
