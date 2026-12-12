import { useEffect, useState } from 'react';
import type { ViewerIdentity } from '../../types';
import { discoverSiteContent } from '../../lib/contentDiscovery.js';
import { EDITOR_IMPORTS_ID, IMPORTS_SCHEMA, readEditorDocument } from '../../lib/collaboration.js';
import { publishJsonResource, quotePublication } from '../../lib/publish.js';
import { ConfirmPublishDialog, type PublishPhase } from '../../components/ConfirmPublishDialog';
import type { PublishRow } from '../../components/PublishProgress';
import { storageScope, createScopedStorage } from '../../lib/storageScope.js';
import { ScreenTitle } from './AdminShell';

/** A coauthor chooses which of their own Migration Publisher catalogs this site shows. */
export function PublisherImportsPanel({ identity, siteId, onRefresh }: { identity: ViewerIdentity; siteId: string; onRefresh: () => void }) {
  const [candidates, setCandidates] = useState<any[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState<string[] | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<any>(null);
  const [phase, setPhase] = useState<PublishPhase>('confirm');
  const [progress, setProgress] = useState<PublishRow[]>([]);
  const [fee, setFee] = useState('');
  const siteName = (identity as any).siteName || identity.qdnName;

  const refresh = async () => {
    setBusy(true);
    try {
      const result: any = await discoverSiteContent({ name: identity.qdnName, service: 'WEBSITE', identifier: 'default' });
      setCandidates(result.candidates);
      setMessage(result.status === 'unavailable' ? result.message : '');
      const doc: any = await readEditorDocument(siteName, identity.qdnName, EDITOR_IMPORTS_ID);
      const connected = doc?.catalogs?.map((ref: any) => ref.identifier) || null;
      setSaved(connected);
      setSelected(connected || result.candidates.filter((candidate: any) => candidate.siteId === siteId).map((candidate: any) => candidate.ref.identifier));
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { if (!identity.owner) void refresh(); }, [identity.qdnName]);
  if (identity.owner) return <p>The owner's Publisher catalog is selected in Content connection on the Dashboard.</p>;

  const toggle = (id: string, on: boolean) => setSelected(on ? [...selected, id] : selected.filter((entry) => entry !== id));
  const review = async () => {
    setPlan({ schema: IMPORTS_SCHEMA, version: 1, canonical_site_name: siteName, site_id: siteId, updated_at: new Date().toISOString(), catalogs: candidates.filter((candidate) => selected.includes(candidate.ref.identifier)).map((candidate) => candidate.ref) });
    setPhase('confirm');
    setFee((await quotePublication(1)).label);
  };
  const confirm = async () => {
    setPhase('publishing');
    setProgress([]);
    const result: any = await publishJsonResource({
      onProgress: setProgress,
      identity, name: identity.qdnName, identifier: EDITOR_IMPORTS_ID, document: plan,
      title: 'CMS Publisher import connections', description: 'Selected imported catalogs for ' + siteName,
      storage: createScopedStorage(localStorage, storageScope({ deployment: { name: siteName, service: 'WEBSITE', identifier: 'default' }, identity, siteId }))
    });
    setMessage(result.message);
    setPhase(result.ok ? 'success' : result.state === 'ambiguous' ? 'ambiguous' : 'error');
    if (result.ok) { setSaved(plan.catalogs.map((ref: any) => ref.identifier)); onRefresh(); }
  };

  return (
    <section aria-labelledby="wpa-imports-title">
      <ScreenTitle id="wpa-imports-title" title="Publisher imports" />
      <p className="wpa-muted">Import with QMS Desktop, then publish with Migration Publisher under <strong>{identity.qdnName}</strong>. Select which of those catalogs {siteName} should display. A catalog with this site's ID is connected automatically; others need this selection.</p>
      {message ? <p className="admin-message" role="status">{message}</p> : null}
      <table className="wpa-list-table">
        <thead>
          <tr>
            <th scope="col" className="wpa-list-table__check"><span className="visually-hidden">Connect</span></th>
            <th scope="col" className="wpa-list-table__primary">Catalog</th>
            <th scope="col">Identifier</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {candidates.length === 0 ? <tr><td colSpan={4} className="wpa-list-table__empty">{busy ? 'Looking for your Publisher catalogs…' : 'No imported catalogs found under your publishing name yet.'}</td></tr> : candidates.map((candidate) => {
            const id = candidate.ref.identifier;
            const isOn = selected.includes(id);
            const wasOn = saved ? saved.includes(id) : false;
            return (
              <tr key={id}>
                <td className="wpa-list-table__check"><input type="checkbox" aria-label={'Connect ' + candidate.title} checked={isOn} onChange={(event) => toggle(id, event.target.checked)} /></td>
                <td className="wpa-list-table__primary"><strong>{candidate.title}</strong></td>
                <td><code>{id}</code></td>
                <td>{isOn === wasOn ? (isOn ? 'Connected' : 'Not connected') : isOn ? 'Will be connected' : 'Will be disconnected'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="wpa-tablenav wpa-tablenav--bottom">
        <button type="button" className="wpa-button-secondary" disabled={busy} onClick={() => void refresh()}>Refresh Publisher catalogs</button>
        <button type="button" className="wpa-button-primary" disabled={busy} onClick={() => void review()}>Review import connections</button>
      </div>
      {plan ? (
        <ConfirmPublishDialog title="Confirm Publisher import connections" phase={phase} progress={progress} statusMessage={message} onCancel={() => setPlan(null)} onClose={() => setPlan(null)} onConfirm={() => void confirm()}>
          <p>Connect {plan.catalogs.length} catalog(s) published by {identity.qdnName}. {fee}</p>
        </ConfirmPublishDialog>
      ) : null}
    </section>
  );
}
