import { useEffect, useRef, useState } from 'react';
import type { ViewerIdentity } from '../../types';
import { loadCatalogForEdit, publishCatalogChange } from '../../lib/siteCatalog.js';
import { createScopedStorage, storageScope } from '../../lib/storageScope.js';
import { quotePublication } from '../../lib/publish.js';
import type { PublishPhase } from '../../components/ConfirmPublishDialog';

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
  }, [kind, name, siteId, reloads]);

  const ask = (next: CatalogPlan) => {
    startedAt.current = Date.now();
    setPlan(next); setPhase('confirm'); setStatus(''); setFee('Checking node fee...');
    quotePublication(next.resources.length + 1).then((quote: any) => setFee(quote.label)).catch(() => setFee('Fee unavailable.'));
  };

  const confirm = async (onDone?: () => void) => {
    if (!plan) return;
    setPhase('publishing');
    setStatus('Waiting for Qortal Hub approval. Large files take time to upload; keep this window open.');
    const scope = storageScope({ deployment: options.deployment, identity, siteId });
    const result: any = await publishCatalogChange({
      kind, identity, name, siteId, baseRevision: revision, change: plan.change, resources: plan.resources,
      storage: createScopedStorage(localStorage, scope), now: startedAt.current,
      onProgress: ((entries: any[]) => setStatus('Publishing: ' + entries.filter((entry) => !['not-sent', 'waiting'].includes(entry.state)).length + ' of ' + entries.length + ' resources.')) as any
    });
    if (!result.ok) {
      setPhase(result.state === 'ambiguous' ? 'ambiguous' : result.state === 'partial' ? 'partial' : 'error');
      setStatus(result.message || 'Nothing was published.');
      return;
    }
    setRevision(result.catalog.revision);
    setItems(result.catalog[kind.list].map(kind.normalize).filter(Boolean));
    setPhase('success');
    setStatus(plan.done);
    onDone?.();
    options.onRefresh();
  };

  return { items, loadState, message, reload: () => setReloads((value) => value + 1), plan, phase, status, fee, ask, confirm, close: () => setPlan(null) };
}
