// A tiny "unsaved changes" registry. A screen with edits it has not saved reports itself here, and the
// app asks before the user leaves the screen or switches project (the edits would be lost).

import { useEffect } from 'react';

const dirty = new Set<string>();

export function useDirtyGuard(id: string, isDirty: boolean): void {
  useEffect(() => {
    if (isDirty) dirty.add(id);
    else dirty.delete(id);
    return () => {
      dirty.delete(id);
    };
  }, [id, isDirty]);
}

/** True when it is fine to go ahead (nothing unsaved, or the user agreed to lose it). */
export function confirmLeave(): boolean {
  if (dirty.size === 0) return true;
  return window.confirm('You have changes that are not saved yet. Leave without saving them?');
}

/** Tell the app that projects were created, renamed or archived so lists refresh. */
export function notifyProjectsChanged(): void {
  window.dispatchEvent(new Event('fms:projects'));
}
