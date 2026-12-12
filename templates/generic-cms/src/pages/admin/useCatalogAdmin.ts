import { useEffect, useRef, useState } from 'react';
import type { ViewerIdentity } from '../../types';
import { loadCatalogForEdit, publishCatalogChange } from '../../lib/siteCatalog.js';
import { createScopedStorage, storageScope } from '../../lib/storageScope.js';
import { quotePublication } from '../../lib/publish.js';
import type { PublishPhase } from '../../components/ConfirmPublishDialog';
import type { PublishRow } from '../../components/PublishProgress';
import { beginPublication, continueInBackground, runningPublication, STILL_CHECKING, useBackgroundCheck, useFinishedPublications, type PublicationArea } from '../../lib/publicationActivity';

type Change = (items: any[]) => any[] | null;
export interface CatalogPlan { title: string; summary: string[]; change: Change; resources: any[]; done: string }

/** Load, confirm and publish one owner catalog (videos, downloads). */
export function useCatalogAdmin<Item>(options: { kind: any; identity: ViewerIdentity; name: string; siteId: string; deployment?: any; onRefresh: () => void }) {
  const { kind, identity, name, siteId } = options;
  const [items, setItems] = useState<Item[]>([]);
  const [revision, setRevision] = useState(0);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [reloads, setReloads] = useState(0);
  const [plan, setPlan] = useState<CatalogPlan | null>(null);
  const [phase, setPhase] = useState<PublishPhase>('confirm');
  const [status, setStatus] = useState('');
  const [fee, setFee] = useState('');
  const [progress, setProgress] = useState<PublishRow[]>([]);
  const area = kind.list as PublicationArea;
  const openPlan = useRef<CatalogPlan | null>(null);
  openPlan.current = plan;
  // A check that ended after this screen was opened again: read the new list.
  const finishedChecks = useFinishedPublications(area);
  // Until a background check ends, the list on this screen is out of date and must not be edited.
  const checking = useBackgroundCheck(area);
  useEffect(() => () => { openPlan.current = null; continueInBackground(area); }, [area]);
  // A repeated attempt must send the same bytes, so the time is fixed per plan.
  const startedAt = useRef(0);

  useEffect(() => {
    let cancelled = false;
    setLoadState('loading');
    loadCatalogForEdit(kind, name, siteId).then((result: any) => {
      if (cancelled) return;
      if (!result.ok) { setLoadState('error'); setMessage(result.errors.join(' ')); return; }
      setItems(result.items);
      setRevision(Number(result.catalog.revision) || 0);
      setLoadState('ready');
    }).catch((error: Error) => { if (!cancelled) { setLoadState('error'); setMessage(error.message); } });
    return () => { cancelled = true; };
  }, [kind, name, siteId, reloads, finishedChecks]);

  const ask = (next: CatalogPlan) => {
    startedAt.current = Date.now();
    setProgress([]); setPlan(next); setPhase('confirm'); setStatus(''); setFee('Checking node fee...');
    quotePublication(next.resources.length + 1).then((quote: any) => setFee(quote.label)).catch(() => setFee('Fee unavailable.'));
  };

  const confirm = async (onDone?: () => void) => {
    if (!plan) return;
    if (runningPublication(area)) { setPhase('error'); setStatus(STILL_CHECKING); return; }
    const job = beginPublication(area, plan.title);
    const open = () => openPlan.current === plan;
    setPhase('publishing');
    setStatus('Waiting for Qortal Hub approval. Large files take time to upload; keep this window open.');
    const scope = storageScope({ deployment: options.deployment, identity, siteId });
    const result: any = await publishCatalogChange({
      kind, identity, name, siteId, baseRevision: revision, change: plan.change, resources: plan.resources,
      storage: createScopedStorage(localStorage, scope), now: startedAt.current,
      onProgress: ((rows: PublishRow[], info?: { published: boolean }) => {
        job.update(rows, info?.published);
        if (!open()) return;
        setProgress(rows);
        if (info?.published) setPhase('verifying');
      }) as any
    });
    job.finish(result.ok, result.ok ? plan.done : result.message || 'The change could not be confirmed.');
    if (!result.ok) {
      if (!open()) return;
      setPhase(result.state === 'ambiguous' ? 'ambiguous' : result.state === 'partial' ? 'partial' : 'error');
      setStatus(result.message || 'Nothing was published.');
      return;
    }
    setRevision(result.catalog.revision);
    setItems(result.catalog[kind.list].map(kind.normalize).filter(Boolean));
    options.onRefresh();
    if (!open()) return;
    setPhase('success');
    setStatus(plan.done);
    onDone?.();
  };

  /** Close the window. Once everything is sent, the check goes on without it. */
  const leave = (onDone?: () => void) => {
    if (phase === 'verifying' && continueInBackground(area)) onDone?.();
    setPlan(null);
  };

  return { items, loadState: checking ? 'loading' as const : loadState, message, reload: () => setReloads((value) => value + 1), plan, phase, status, fee, progress, ask, confirm, leave, close: () => setPlan(null) };
}
