import { useSyncExternalStore } from 'react';

/**
 * Publications whose window the owner closed after everything was sent.
 *
 * The read-back goes on without the window and without the screen that started
 * it, so its outcome is kept here and shown on every admin screen. Only the
 * page's memory is used: after a reload the pending-publication records of
 * publish.js still stop a second send.
 */
export type PublicationArea = 'posts' | 'galleries' | 'videos' | 'projects';

export interface PublicationJob {
  id: number;
  area: PublicationArea;
  title: string;
  /** Ids of the drafts or items that must not be opened meanwhile. */
  ids: string[];
  background: boolean;
  state: 'running' | 'done' | 'problem';
  /** Everything is sent; only the check is left. */
  published: boolean;
  total: number;
  verified: number;
  message: string;
}

let jobs: PublicationJob[] = [];
let finished: Record<string, number> = {};
let nextId = 1;
const listeners = new Set<() => void>();

function change(next: PublicationJob[]) {
  jobs = next;
  listeners.forEach((listener) => listener());
}

const patch = (id: number, values: Partial<PublicationJob>) => change(jobs.map((job) => (job.id === id ? { ...job, ...values } : job)));

export function beginPublication(area: PublicationArea, title: string, ids: Array<string | null | undefined> = []) {
  const id = nextId++;
  change([...jobs, { id, area, title, ids: ids.filter(Boolean).map(String), background: false, state: 'running', published: false, total: 0, verified: 0, message: '' }]);
  return {
    update(rows: Array<{ state: string }>, published = false) {
      patch(id, { published, total: rows.length, verified: rows.filter((row) => row.state === 'remote-verified' || row.state === 'reused').length });
    },
    /** A publication that ended with its window open has already shown its result there. */
    finish(ok: boolean, message: string) {
      const job = jobs.find((entry) => entry.id === id);
      if (!job) return;
      if (!job.background) { change(jobs.filter((entry) => entry.id !== id)); return; }
      finished = { ...finished, [job.area]: (finished[job.area] || 0) + 1 };
      patch(id, { state: ok ? 'done' : 'problem', message });
    }
  };
}

/** The window is gone; returns false when nothing is running. */
export function continueInBackground(area: PublicationArea) {
  const job = runningPublication(area);
  if (!job) return false;
  patch(job.id, { background: true });
  return true;
}

export function runningPublication(area: PublicationArea) {
  return jobs.find((job) => job.area === area && job.state === 'running') || null;
}

export function dismissPublication(id: number) {
  change(jobs.filter((job) => job.id !== id || job.state === 'running'));
}

export const STILL_CHECKING = 'The previous publication is still being checked on QDN. Try again when the check is finished. Nothing was published.';

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function useBackgroundPublications() {
  return useSyncExternalStore(subscribe, () => jobs, () => jobs).filter((job) => job.background);
}

/** True while an area is checked without a window; its lists are out of date until then. */
export function useBackgroundCheck(area: PublicationArea) {
  return useBackgroundPublications().some((job) => job.area === area && job.state === 'running');
}

/** Counts the background checks that ended, so a screen can read its data again. */
export function useFinishedPublications(area: PublicationArea) {
  return useSyncExternalStore(subscribe, () => finished[area] || 0, () => 0);
}
