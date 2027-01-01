import { useEffect } from 'react';

let unsavedScreens = 0;

/** True while a screen with unsaved changes is open. */
export function hasUnsavedWork() {
  return unsavedScreens > 0;
}

/**
 * Warn before a browser-level navigation when the editor has unsaved changes.
 * In-app navigation is guarded explicitly by the editor's Back button so the
 * owner can choose Save draft / Discard / Stay.
 */
export function useUnsavedGuard(dirty) {
  useEffect(() => {
    if (!dirty || typeof window === 'undefined') return undefined;
    const handler = (event) => {
      event.preventDefault();
      event.returnValue = 'You have unsaved changes. Save a local draft or discard them before leaving.';
      return event.returnValue;
    };
    window.addEventListener('beforeunload', handler);
    unsavedScreens += 1;
    return () => {
      unsavedScreens -= 1;
      window.removeEventListener('beforeunload', handler);
    };
  }, [dirty]);
}
