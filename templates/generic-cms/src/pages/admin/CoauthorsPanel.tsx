import { useEffect, useState } from 'react';
import type { ViewerIdentity } from '../../types';
import { buildTeamChange, loadTeam, TEAM_ID } from '../../lib/collaboration.js';
import { publishJsonResource, quotePublication } from '../../lib/publish.js';
import { ConfirmPublishDialog, type PublishPhase } from '../../components/ConfirmPublishDialog';
import type { PublishRow } from '../../components/PublishProgress';
import { createScopedStorage, storageScope } from '../../lib/storageScope.js';
import { ScreenTitle } from './AdminShell';

/**
 * Users screen: the owner adds and removes coauthors. Coauthors publish with
 * their own Qortal names; the owner-published registry pins each name to its
 * address. Changes are drafted here and published in one Hub approval.
 */
export function CoauthorsPanel({ identity, onRefresh }: { identity: ViewerIdentity; onRefresh: () => void }) {
  const [names, setNames] = useState<string[]>([]);
  const [current, setCurrent] = useState<any>(null);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [resettable, setResettable] = useState(false);
  const [reset, setReset] = useState(false);
  const [plan, setPlan] = useState<any>(null);
  const [phase, setPhase] = useState<PublishPhase>('confirm');
  const [progress, setProgress] = useState<PublishRow[]>([]);
  const [fee, setFee] = useState('');
  const siteName = (identity as any).siteName || identity.qdnName;

  const reload = async () => {
    setLoading(true);
    const result: any = await loadTeam(siteName);
    if (result.ok) {
      setCurrent(result.team);
      setNames(result.team.authors.map((author: any) => author.name));
      setMessage('');
      setResettable(false);
    } else {
      setMessage(result.message || 'Coauthors are unavailable.');
      if (result.resettable) {
        setCurrent({ revision: result.previousRevision, authors: [] });
        setNames([]);
        setResettable(true);
        setReset(false);
      }
    }
    setLoading(false);
  };
  useEffect(() => { void reload(); }, [siteName]);

  if (!identity.owner || identity.role !== 'owner') return <p>Only the site owner can manage coauthors.</p>;

  const approved = new Set<string>((current?.authors || []).map((author: any) => String(author.name).toLowerCase()));
  const removed = (current?.authors || []).filter((author: any) => !names.some((entry) => entry.toLowerCase() === String(author.name).toLowerCase()));
  const changed = removed.length > 0 || names.some((entry) => !approved.has(entry.toLowerCase()));

  const add = () => {
    const entry = name.trim();
    if (!entry) return;
    if (entry.toLowerCase() === String(siteName).toLowerCase()) { setMessage('The site owner already has full access.'); return; }
    if (names.some((existing) => existing.toLowerCase() === entry.toLowerCase())) { setMessage('That name is already listed.'); return; }
    if (names.length >= 25) { setMessage('A site can have at most 25 coauthors.'); return; }
    setNames([...names, entry]);
    setName('');
    setMessage('“' + entry + '” added to the draft. Review and publish the changes to approve it.');
  };

  const prepare = async () => {
    try {
      setMessage('Verifying registered names…');
      const doc = await buildTeamChange({ identity, names, baseRevision: current?.revision || 0, reset });
      setPlan(doc);
      setPhase('confirm');
      setMessage('');
      setFee((await quotePublication(1)).label);
    } catch (error) {
      setMessage((error as Error).message);
    }
  };

  const publish = async () => {
    setPhase('publishing');
    setProgress([]);
    const fresh: any = await loadTeam(siteName);
    if ((!fresh.ok && !(reset && fresh.resettable)) || (fresh.ok ? fresh.team.revision : fresh.previousRevision) !== current?.revision) {
      setPhase('error');
      setMessage('The coauthor list changed or could not be verified. Reload before publishing.');
      return;
    }
    const result: any = await publishJsonResource({
      onProgress: setProgress,
      identity,
      name: siteName,
      identifier: TEAM_ID,
      document: plan,
      title: 'CMS coauthors',
      description: 'Owner-approved editorial names and pinned addresses.',
      storage: createScopedStorage(localStorage, storageScope({ deployment: { service: 'WEBSITE', name: siteName, identifier: 'default' }, identity, siteId: 'coauthors' }))
    });
    setMessage(result.message);
    setPhase(result.ok ? 'success' : result.state === 'ambiguous' ? 'ambiguous' : 'error');
    if (result.ok) { setCurrent(plan); onRefresh(); }
  };

  return (
    <section aria-labelledby="wpa-users-title">
      <ScreenTitle id="wpa-users-title" title="Coauthors" />
      <p className="wpa-muted">Approved coauthors can edit all site content and publish with their own Qortal names. Only you manage this list. Removing a name stops its future publications from showing on this site after a refresh; its earlier QDN resources stay under that author's name.</p>
      {message ? <p className="admin-message" role="status">{message}</p> : null}
      {loading ? <p role="status">Loading the owner-published registry…</p> : (
        <div className="wpa-col-wrap">
          <div className="wpa-col-left">
            <h2 className="wpa-form-title">Add New Coauthor</h2>
            <form onSubmit={(event) => { event.preventDefault(); add(); }}>
              <label className="wpa-field">Registered Qortal name
                <input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} autoComplete="off" spellCheck={false} />
              </label>
              <p className="wpa-muted">The name must be registered on Qortal. Its address is verified and pinned when you publish.</p>
              <p><button type="submit" className="wpa-button-secondary" disabled={!name.trim() || names.length >= 25}>Add coauthor</button></p>
            </form>
            {resettable ? (
              <label className="wpa-check"><input type="checkbox" checked={reset} onChange={(event) => setReset(event.target.checked)} /> Rebuild the previous owner's permission registry for the current owner</label>
            ) : null}
          </div>
          <div className="wpa-col-right">
            <div className="wpa-tablenav">
              <div className="wpa-tablenav__pages"><span className="wpa-tablenav__count">{names.length + 1} user{names.length ? 's' : ''}</span></div>
            </div>
            <table className="wpa-list-table">
              <thead>
                <tr>
                  <th scope="col" className="wpa-list-table__primary">Name</th>
                  <th scope="col">Address</th>
                  <th scope="col">Role</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="wpa-list-table__primary"><strong>{siteName}</strong></td>
                  <td><code>{identity.address}</code></td>
                  <td>Owner</td>
                </tr>
                {names.map((entry, index) => {
                  const record = (current?.authors || []).find((author: any) => author.name === entry);
                  return (
                    <tr key={entry}>
                      <td className="wpa-list-table__primary">
                        <strong>{entry}</strong>
                        <div className="wpa-row-actions">
                          <button type="button" className="wpa-button-link wpa-button-link--delete" aria-label={'Remove ' + entry} onClick={() => setNames(names.filter((_, itemIndex) => itemIndex !== index))}>Remove</button>
                        </div>
                      </td>
                      <td>{record?.address ? <code>{record.address}</code> : <span className="wpa-muted-inline">Verified when published</span>}</td>
                      <td>{approved.has(entry.toLowerCase()) ? 'Coauthor' : 'Coauthor · not yet published'}</td>
                    </tr>
                  );
                })}
                {removed.map((author: any) => (
                  <tr key={'removed-' + author.name}>
                    <td className="wpa-list-table__primary">
                      <del>{author.name}</del>
                      <div className="wpa-row-actions">
                        <button type="button" className="wpa-button-link" aria-label={'Keep ' + author.name} onClick={() => setNames([...names, author.name])}>Undo remove</button>
                      </div>
                    </td>
                    <td><code>{author.address}</code></td>
                    <td>Removed · not yet published</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="wpa-tablenav wpa-tablenav--bottom">
              <button type="button" className="wpa-button-secondary" onClick={() => void reload()}>Reload coauthors</button>
              <button type="button" className="wpa-button-primary" disabled={!current || (resettable && !reset) || (!changed && !reset)} onClick={() => void prepare()}>Review coauthor changes</button>
              <span className="wpa-muted-inline">Registry revision {current?.revision || 0}{changed ? ' · unpublished changes' : ''}</span>
            </div>
          </div>
        </div>
      )}
      {plan ? (
        <ConfirmPublishDialog title="Confirm coauthor permissions" phase={phase} progress={progress} statusMessage={message} onConfirm={() => void publish()} onCancel={() => setPlan(null)} onClose={() => setPlan(null)}>
          <p>Publish revision {plan.revision} under {siteName}. Approved names: {plan.authors.map((author: any) => author.name).join(', ') || 'none'}.</p>
          <ul>{plan.authors.map((author: any) => <li key={author.name}>{author.name} · {author.address}</li>)}</ul>
          <p>{fee}</p>
          <p>These names receive full content editing access. Only the canonical owner retains coauthor management.</p>
        </ConfirmPublishDialog>
      ) : null}
    </section>
  );
}
