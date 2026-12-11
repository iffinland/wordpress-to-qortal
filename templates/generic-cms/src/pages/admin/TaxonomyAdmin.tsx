import { useEffect, useMemo, useState } from 'react';
import type { CmsDataset, ViewerIdentity } from '../../types';
import { loadNativeIndex, publishTaxonomyChange } from '../../lib/authoring.js';
import { createScopedStorage, storageScope } from '../../lib/storageScope.js';

type Kind = 'categories' | 'tags';
type EditState = { kind: Kind; id: string; name: string } | null;
type ConfirmState = { kind: Kind; id: string } | null;

/**
 * Owner-side category and tag maintenance for CMS-authored taxonomy.
 *
 * The term id stays stable on rename, so every CMS entry follows without a
 * rewrite of content resources. Imported WordPress taxonomy is read-only and
 * is never modified by this screen.
 */
export function TaxonomyAdmin(props: {
  identity: ViewerIdentity;
  name: string;
  siteId: string;
  deployment?: any;
  dataset: CmsDataset | null;
  onRefresh: () => void;
  /** Show one taxonomy screen (Categories or Tags); both when omitted. */
  only?: Kind;
}) {
  const scope = useMemo(() => storageScope({
    deployment: props.deployment,
    identity: props.identity,
    siteId: props.siteId
  }), [props.deployment, props.identity, props.siteId]);
  const [index, setIndex] = useState<any>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EditState>(null);
  const [confirming, setConfirming] = useState<ConfirmState>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const reload = async () => {
    setLoading(true);
    const result = await loadNativeIndex(props.name, props.siteId);
    if (result.ok) {
      setIndex(result.index);
      setRevision(Number(result.index.revision) || 0);
      setMessage('');
    } else {
      setMessage('The CMS taxonomy could not be read: ' + result.errors.join(' '));
    }
    setLoading(false);
  };

  useEffect(() => {
    let cancelled = false;
    loadNativeIndex(props.name, props.siteId).then((result: any) => {
      if (cancelled) return;
      if (result.ok) {
        setIndex(result.index);
        setRevision(Number(result.index.revision) || 0);
      } else {
        setMessage('The CMS taxonomy could not be read: ' + result.errors.join(' '));
      }
      setLoading(false);
    }).catch((error: Error) => {
      if (!cancelled) { setMessage(error.message); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, [props.name, props.siteId]);

  const nativeItems = useMemo(
    () => (props.dataset ? [...props.dataset.posts, ...props.dataset.pages].filter((item) => item.native) : []),
    [props.dataset]
  );
  const importedItems = useMemo(
    () => (props.dataset ? [...props.dataset.posts, ...props.dataset.pages].filter((item) => !item.native) : []),
    [props.dataset]
  );
  const idsFor = (kind: Kind, item: any) => (kind === 'categories' ? item.categoryIds : item.tagIds) || [];
  const usedByNative = (kind: Kind, id: string) => nativeItems.filter((item) => idsFor(kind, item).includes(id)).length;
  const usedByImported = (kind: Kind, id: string) => importedItems.some((item) => idsFor(kind, item).includes(id));

  const saveRename = async () => {
    if (!editing || !scope) { setMessage('Verify the owner account before changing taxonomy.'); return; }
    setBusy(true);
    const result: any = await publishTaxonomyChange({
      identity: props.identity,
      name: props.name,
      siteId: props.siteId,
      kind: editing.kind,
      action: 'rename',
      termId: editing.id,
      newName: editing.name,
      baseRevision: revision,
      storage: createScopedStorage(localStorage, scope),
      usedByImported: usedByImported(editing.kind, editing.id)
    });
    setBusy(false);
    if (result.ok) {
      setIndex(result.index);
      setRevision(Number(result.index.revision) || revision);
      setEditing(null);
      setMessage('Renamed. The term id and slug stay stable; existing CMS content keeps the same classification.');
      props.onRefresh();
      return;
    }
    setMessage(result.message || 'The rename could not be confirmed.');
    if (result.index) { setIndex(result.index); setRevision(Number(result.index.revision) || revision); }
  };

  const removeTerm = async () => {
    if (!confirming || !scope) { setMessage('Verify the owner account before changing taxonomy.'); return; }
    setBusy(true);
    const result: any = await publishTaxonomyChange({
      identity: props.identity,
      name: props.name,
      siteId: props.siteId,
      kind: confirming.kind,
      action: 'delete',
      termId: confirming.id,
      baseRevision: revision,
      storage: createScopedStorage(localStorage, scope),
      usedByImported: usedByImported(confirming.kind, confirming.id)
    });
    setBusy(false);
    if (result.ok) {
      setIndex(result.index);
      setRevision(Number(result.index.revision) || revision);
      setConfirming(null);
      setMessage('Term removed from the CMS taxonomy and from CMS-authored items. Imported content is unchanged.');
      props.onRefresh();
      return;
    }
    setMessage(result.message || 'The removal could not be confirmed.');
    if (result.index) { setIndex(result.index); setRevision(Number(result.index.revision) || revision); }
  };

  const [createName, setCreateName] = useState('');
  const [createSlug, setCreateSlug] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const PER_PAGE = 20;

  const createTerm = async (kind: Kind) => {
    if (!scope) { setMessage('Verify the owner account before changing taxonomy.'); return; }
    setBusy(true);
    const result: any = await publishTaxonomyChange({
      identity: props.identity,
      name: props.name,
      siteId: props.siteId,
      kind,
      action: 'create',
      newName: createName,
      slug: createSlug,
      catalogTerms: props.dataset ? props.dataset[kind] : [],
      baseRevision: revision,
      storage: createScopedStorage(localStorage, scope)
    });
    setBusy(false);
    if (result.ok) {
      setIndex(result.index);
      setRevision(Number(result.index.revision) || revision);
      setCreateName('');
      setCreateSlug('');
      setMessage((kind === 'categories' ? 'Category' : 'Tag') + ' “' + result.term.name + '” added.');
      props.onRefresh();
      return;
    }
    setMessage(result.message || 'The term could not be added.');
    if (result.index) { setIndex(result.index); setRevision(Number(result.index.revision) || revision); }
  };

  /** WordPress-style terms screen: an add form on the left, every term in a table on the right. */
  const renderScreen = (kind: Kind) => {
    const singular = kind === 'categories' ? 'Category' : 'Tag';
    const managed: any[] = Array.isArray(index && index[kind]) ? index[kind] : [];
    const managedIds = new Set(managed.map((term) => String(term.id)));
    const all = new Map<string, any>();
    for (const term of props.dataset ? props.dataset[kind] : []) all.set(String(term.id), term);
    for (const term of managed) all.set(String(term.id), { ...all.get(String(term.id)), ...term });
    const allItems = props.dataset ? [...props.dataset.posts, ...props.dataset.pages] : [];
    const q = query.trim().toLowerCase();
    const rows = [...all.values()]
      .filter((term) => !q || String(term.name).toLowerCase().includes(q) || String(term.slug || '').toLowerCase().includes(q))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
    const current = Math.min(page, pages);
    const visible = rows.slice((current - 1) * PER_PAGE, current * PER_PAGE);
    return (
      <div className="wpa-col-wrap">
        <div className="wpa-col-left">
          <h2 className="wpa-form-title">Add New {singular}</h2>
          <form onSubmit={(event) => { event.preventDefault(); void createTerm(kind); }}>
            <label className="wpa-field">Name
              <input value={createName} maxLength={80} onChange={(event) => setCreateName(event.target.value)} />
            </label>
            <p className="wpa-muted">The name is how it appears on your site.</p>
            <label className="wpa-field">Slug
              <input value={createSlug} maxLength={80} onChange={(event) => setCreateSlug(event.target.value)} inputMode="url" spellCheck={false} />
            </label>
            <p className="wpa-muted">The “slug” is the URL-friendly version of the name. It is usually all lowercase and contains only letters, numbers, and hyphens.</p>
            <p><button type="submit" className="wpa-button-primary" disabled={busy || !createName.trim() || !scope}>Add New {singular}</button></p>
            <p className="wpa-muted">Adding publishes a new revision of the CMS content index; Qortal Hub asks for approval.</p>
          </form>
        </div>
        <div className="wpa-col-right">
          <div className="wpa-tablenav">
            <form className="wpa-search-box" role="search" onSubmit={(event) => event.preventDefault()}>
              <label className="visually-hidden" htmlFor={'wpa-term-search-' + kind}>Search {kind}</label>
              <input id={'wpa-term-search-' + kind} type="search" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
            </form>
            <div className="wpa-tablenav__pages">
              <span className="wpa-tablenav__count">{rows.length} item{rows.length === 1 ? '' : 's'}</span>
              {pages > 1 ? (
                <span className="wpa-pagination">
                  <button type="button" className="wpa-button-secondary" onClick={() => setPage(current - 1)} disabled={current === 1} aria-label="Previous page">‹</button>
                  <span className="wpa-pagination__current">{current} of {pages}</span>
                  <button type="button" className="wpa-button-secondary" onClick={() => setPage(current + 1)} disabled={current === pages} aria-label="Next page">›</button>
                </span>
              ) : null}
            </div>
          </div>
          <table className="wpa-list-table">
            <thead>
              <tr>
                <th scope="col" className="wpa-list-table__primary">Name</th>
                <th scope="col">Slug</th>
                <th scope="col">Source</th>
                <th scope="col" className="wpa-num">Count</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? <tr><td colSpan={4} className="wpa-list-table__empty">No {kind} found.</td></tr> : visible.map((term) => {
                const id = String(term.id);
                const isManaged = managedIds.has(id);
                const imported = usedByImported(kind, id);
                const count = allItems.filter((item) => idsFor(kind, item).map(String).includes(id)).length;
                const editable = isManaged && !imported;
                return (
                  <tr key={id}>
                    <td className="wpa-list-table__primary">
                      {editing && editing.kind === kind && editing.id === id ? (
                        <div className="wpa-inline-edit">
                          <label className="visually-hidden" htmlFor={'rename-' + kind + '-' + id}>New {kind === 'categories' ? 'category' : 'tag'} name</label>
                          <input id={'rename-' + kind + '-' + id} value={editing.name} maxLength={80} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
                          <button type="button" className="wpa-button-primary" onClick={saveRename} disabled={busy}>Save name</button>
                          <button type="button" className="wpa-button-secondary" onClick={() => setEditing(null)} disabled={busy}>Cancel</button>
                        </div>
                      ) : <strong className="wpa-term-name">{term.name}</strong>}
                      {confirming && confirming.kind === kind && confirming.id === id ? (
                        <div className="wpa-inline-edit">
                          <span role="alert">Remove “{term.name}” from CMS content?</span>
                          <button type="button" className="button button--danger" onClick={removeTerm} disabled={busy}>Remove term</button>
                          <button type="button" className="wpa-button-secondary" onClick={() => setConfirming(null)} disabled={busy}>Cancel</button>
                        </div>
                      ) : null}
                      <div className="wpa-row-actions">
                        {editable ? (
                          <>
                            <button type="button" className="wpa-button-link" aria-label={'Rename ' + term.name} onClick={() => { setConfirming(null); setEditing({ kind, id, name: term.name }); }} disabled={busy}>Rename</button> |{' '}
                            <button type="button" className="wpa-button-link wpa-button-link--delete" aria-label={'Delete ' + term.name} onClick={() => { setEditing(null); setConfirming({ kind, id }); }} disabled={busy}>Delete</button> |{' '}
                          </>
                        ) : null}
                        <a href={'#/' + (kind === 'categories' ? 'category' : 'tag') + '/' + encodeURIComponent(term.slug || id)}>View</a>
                      </div>
                    </td>
                    <td>{term.slug || '—'}</td>
                    <td>{isManaged ? (imported ? 'CMS · also used by imported content' : 'CMS') : 'Imported (read-only)'}</td>
                    <td className="wpa-num">{count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="wpa-muted">
            Revision {revision}. Renaming changes the display name only; the stable id and URL slug are preserved. Deleting removes the term from
            CMS-authored items. Imported WordPress terms are read-only.
          </p>
        </div>
      </div>
    );
  };

  if (loading) return <p className="muted">Reading the CMS taxonomy…</p>;
  const kinds: Kind[] = props.only ? [props.only] : ['categories', 'tags'];
  return (
    <div className="admin-section" aria-labelledby="taxonomy-title">
      <h2 id="taxonomy-title">{props.only === 'tags' ? 'Tags' : props.only === 'categories' ? 'Categories' : 'Categories and tags'}</h2>
      {message ? <p className="admin-message" role="status">{message}</p> : null}
      {!scope ? <p className="muted">Verify the owner account to manage taxonomy.</p> : null}
      {kinds.map((kind) => <div key={kind}>{props.only ? null : <h3>{kind === 'categories' ? 'Categories' : 'Tags'}</h3>}{renderScreen(kind)}</div>)}
      <div className="admin-toolbar">
        <button type="button" className="wpa-button-secondary" onClick={reload} disabled={busy}>Reload taxonomy</button>
      </div>
    </div>
  );
}
