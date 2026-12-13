import React, { useEffect, useRef, useState } from 'react';
import type { ProjectDocument } from '../../shared/types.js';
import { WordPressConnection, wordpressAuth, type WordPressAuthMode } from './WordPressConnection.js';
import { api } from '../api.js';
import { Alert, Card, ErrorText, Field } from './Common.js';
import { splitTags, tagProblem } from '../../../../lib/qdn-listing.js';
import { ListingFields, storedWebsite, websiteService } from './ListingFields.js';

type Review = { token: string; needsConfirmation: boolean; approved: boolean; target: { name: string; service: string; cms: string }; conflicts: Array<{ id: string; name: string }>; remote: { status: string; message: string } };
/**
 * Checks the address by itself (or on request with `manual`) and asks only when the
 * package would replace something, or when that cannot be checked.
 */
export function DestinationReview({ projectId, nodeUrl, manual = false, onReady }: { projectId: string; nodeUrl: string; manual?: boolean; onReady?: (ready: boolean) => void }) {
  const [review, setReview] = useState<Review | null>(null);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(!manual);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    if (manual && attempt === 0) return;
    let current = true;
    setBusy(true); setError(null); setReview(null); setApproved(false); ready.current?.(false);
    // The node address can change while the user types it.
    const timer = setTimeout(() => {
      api().workflow(projectId, 'destination', { nodeUrl }).then((value) => {
        if (!current) return;
        const next = value as unknown as Review;
        setReview(next); setApproved(next.approved);
        if (!next.needsConfirmation || next.approved) ready.current?.(true);
      }).catch((err) => { if (current) setError(err); }).finally(() => { if (current) setBusy(false); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [projectId, nodeUrl, attempt, manual]);
  async function approve(token: string) {
    setBusy(true); setError(null);
    try { await api().workflow(projectId, 'approveDestination', { token }); setApproved(true); ready.current?.(true); }
    catch (err) { setError(err); } finally { setBusy(false); }
  }
  const retry = <button disabled={busy} onClick={() => setAttempt(value => value + 1)}>{manual && attempt === 0 ? 'Check publishing address' : 'Check again'}</button>;
  return <Card title="Publishing address">
    <ErrorText error={error} />
    {!review && (busy ? <p className="muted" aria-live="polite">Checking the publishing address…</p> : retry)}
    {review && <div className="stack-sm"><p><strong>{review.target.service} / {review.target.name}</strong></p>
      <Alert tone={review.needsConfirmation ? 'warn' : 'good'}>{review.remote.message}</Alert>
      {review.conflicts.length > 0 && <Alert tone="warn">Other projects on this computer use the same address: {review.conflicts.map(entry => entry.name).join(', ')}. To keep their website, continue that project or choose another Qortal name.</Alert>}
      {review.needsConfirmation && <label className="checkbox"><input type="checkbox" checked={approved} disabled={busy || approved} onChange={() => void approve(review.token)} />I understand that this package can replace the website at this address.</label>}
      {review.remote.status === 'unknown' && <div>{retry}</div>}
    </div>}
  </Card>;
}

export function ProjectSettings({ project, nodeUrl, onSaved, onBack }: { project: ProjectDocument; nodeUrl: string; onSaved: () => Promise<void>; onBack: () => void }) {
  const website = storedWebsite(project) ?? {};
  const [name, setName] = useState(project.name);
  const [title, setTitle] = useState(String(project.target.siteName ?? project.name));
  const [description, setDescription] = useState(String(project.target.siteDescription ?? ''));
  const [target, setTarget] = useState(String(project.target.qdnName ?? ''));
  const [service, setService] = useState(websiteService(project));
  const [category, setCategory] = useState(String(website.category ?? ''));
  const [tags, setTags] = useState(splitTags(website.tags).join(', '));
  const [cms, setCms] = useState(String(website.cms ?? 'generic-cms'));
  const [keyringAvailable, setKeyringAvailable] = useState(false);
  useEffect(() => { void api().app.settings().then(value => setKeyringAvailable(value.keyring.available)).catch(() => {}); }, []);
  const [authMode, setAuthMode] = useState<WordPressAuthMode>(() => ['none', 'session', 'application_password'].includes(String(project.source.authMode)) ? project.source.authMode as WordPressAuthMode : ((project.settings.desktopWizard as Record<string, unknown> | undefined)?.authMode as WordPressAuthMode ?? 'none'));
  const [browserOpened, setBrowserOpened] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [migration, setMigration] = useState<Record<string, unknown> | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  async function perform(task: () => Promise<void>) { setBusy(true); setError(null); try { await task(); } catch (err) { setError(err); } finally { setBusy(false); } }
  async function save() {
    // Reset first checks unresolved publications; metadata can never invalidate a pending package silently.
    const changed = target.trim() !== project.target.qdnName;
    if (changed && !migration) {
      const identity = await api().identity.get(project.id);
      if (identity.mappings.length) { setMigration(await api().identity.migrationPreview(project.id, { qdnName: target.trim() })); return; }
    }
    if (migration && !confirm) throw new Error('Review and confirm the new publishing destination first.');
    await api().workflow(project.id, 'reset');
    if (migration) await api().identity.applyMigration(project.id, String(migration.token));
    await api().projects.update(project.id, { name: name.trim(), target: { qdnName: target.trim(), siteName: title.trim(), siteDescription: description.trim() }, settings: { website: { ...website, cms, service, tagline: description.trim(), category, tags: splitTags(tags) }, destinationApproval: null, destinationReview: null } });
    setMigration(null); setConfirm(false); setNotice('Project settings saved. The site identity and previous publication history are preserved.'); await onSaved();
  }
  return <div className="stack">
    <div className="row between wrap gap"><div><h2>Project settings</h2><p className="muted">Your local project name, WordPress login and Qortal publishing name are separate settings.</p></div><button onClick={onBack}>Back to project</button></div>
    <ErrorText error={error} />{notice && <Alert tone="good">{notice}</Alert>}
    <Card title="Project and website"><div className="stack">
      <Field label="Local project name" hint="Only the name in QMS changes. It does not create another website."><input value={name} maxLength={120} onChange={event => setName(event.target.value)} /></Field>
      <button disabled={busy || !name.trim()} onClick={() => void perform(async () => { await api().projects.update(project.id, { name: name.trim() }); setNotice('Local project name saved.'); await onSaved(); })}>Save local name</button>
      <Field label="Website title"><input value={title} maxLength={120} onChange={event => setTitle(event.target.value)} /></Field>
      <Field label="Website description"><textarea value={description} maxLength={1000} onChange={event => setDescription(event.target.value)} /></Field>
      <ListingFields category={category} onCategory={setCategory} tags={tags} onTags={setTags} />
      <Field label="Qortal publishing name" hint="Changing this name requires publication at the new address. Previous QDN resources stay at their original address."><input value={target} onChange={event => { setTarget(event.target.value); setMigration(null); setConfirm(false); }} /></Field>
      <div className="grid-2"><Field label="Publication type"><select value={cms} onChange={event => setCms(event.target.value)}><option value="generic-cms">Website and content</option><option value="none">Content only</option></select></Field>
      <Field label="Website service"><select value={service} onChange={event => setService(event.target.value)}><option>WEBSITE</option><option>APP</option></select></Field></div>
      <p className="small muted">Finish or reconcile any pending package before changing website settings. The updated title, description or address reaches Qortal through your next published package.</p>
      {migration && <Alert tone="warn" title="Publishing destination changes"><p>{String(migration.mappingCount)} identities will use the new destination. Previous verification cannot prove publication at the new address.</p><label className="checkbox"><input type="checkbox" checked={confirm} onChange={event => setConfirm(event.target.checked)} />I want to prepare this site for the new Qortal name.</label></Alert>}
      <button className="primary" disabled={busy || !title.trim() || !name.trim() || !target.trim() || Boolean(tagProblem(tags)) || Boolean(migration && !confirm)} onClick={() => void perform(save)}>{migration ? 'Confirm and save new destination' : 'Save website settings'}</button>
    </div></Card>
    <Card title="WordPress connection"><p>{String(project.source.baseUrl ?? '')}</p><p className="small muted">Use a separate project for another source website. Choose your access method or sign in again here if your saved session has expired.</p>
      <WordPressConnection mode={authMode} onMode={value => { setAuthMode(value); setPassword(''); setBrowserOpened(false); }} username={username} onUsername={setUsername} password={password} onPassword={setPassword} remember={remember} onRemember={setRemember} keyringAvailable={keyringAvailable} busy={busy} browserOpened={browserOpened}
        onOpenBrowser={() => void perform(async () => { await api().sources.openLogin(project.id); setBrowserOpened(true); })}
        onUseBrowser={() => void perform(async () => { const result = await api().sources.completeLogin(project.id); if (result.status !== 'completed' || !result.report?.ok) throw new Error(result.error?.message ?? 'The website did not allow REST access with this session.'); setBrowserOpened(false); setPassword(''); setNotice('Signed-in website session checked. You can continue your project.'); await onSaved(); })} />
      <div className="row gap wrap"><button disabled={busy || (authMode !== 'none' && (!username || !password))} onClick={() => void perform(async () => { const result = await api().sources.validate(project.id, { auth: wordpressAuth(authMode, username, password), remember, source: project.source }); if (result.status !== 'completed' || !result.report?.ok) throw new Error(result.error?.message ?? 'WordPress connection failed.'); setPassword(''); setNotice('WordPress connection checked. You can continue your saved project.'); await onSaved(); })}>Test and save connection</button><button disabled={busy} onClick={() => void perform(async () => { await api().credentials.forget(project.id); setNotice('Saved WordPress login removed.'); })}>Forget saved login</button></div>
    </Card>
    <DestinationReview key={String(project.target.qdnName) + JSON.stringify(project.settings.website ?? null)} projectId={project.id} nodeUrl={nodeUrl} manual />
  </div>;
}
