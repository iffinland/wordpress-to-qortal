import { useEffect, useMemo, useState } from 'react';
import type { CmsContentItem, CmsDataset } from '../../../types';
import { postHref, pageHref } from '../../../lib/routes.js';
import { formatDate } from '../../../lib/text.js';
import { publicationLabel } from './editorUtils';

type Row = {
  key: string;
  kind: 'draft' | 'native' | 'imported';
  title: string;
  slug: string;
  type: 'post' | 'page';
  author: string;
  categories: string[];
  tags: string[];
  dateLabel: string;
  date: string | null;
  source: string;
  id: string;
  item?: CmsContentItem;
};
type View = 'all' | 'published' | 'drafts' | 'native' | 'imported';
const PER_PAGE = 20;

/**
 * List screen of posts or pages in the familiar table layout: status views,
 * search, bulk actions on local drafts, row actions and pagination. Local
 * drafts, CMS-authored and imported items appear together, newest first.
 */
export function PostsListTable(props: {
  contentType: 'post' | 'page';
  dataset: CmsDataset | null;
  drafts: any[];
  nativePosts: CmsContentItem[];
  importedItems: CmsContentItem[];
  ownerName: string;
  onEditDraft: (id: string) => void;
  onDeleteDraft: (id: string) => void;
  onEditPublished: (id: string) => void;
  onEditImported: (id: string) => void;
  onDeletePublished?: (id: string) => void;
}) {
  const [view, setView] = useState<View>('all');
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState('');
  const [notice, setNotice] = useState('');

  const terms = useMemo(() => {
    const categories = new Map((props.dataset?.categories || []).map((term) => [String(term.id), term.name]));
    const tags = new Map((props.dataset?.tags || []).map((term) => [String(term.id), term.name]));
    return { categories, tags };
  }, [props.dataset]);

  const rows = useMemo<Row[]>(() => {
    const names = (ids: string[] | undefined, map: Map<string, string>) => (ids || []).map((id) => map.get(String(id))).filter(Boolean) as string[];
    const fromItem = (item: CmsContentItem, kind: 'native' | 'imported'): Row => ({
      key: kind + ':' + item.id,
      kind,
      id: item.id,
      item,
      title: item.title,
      slug: item.slug,
      type: item.type,
      author: item.collaborationPublisher || props.ownerName,
      categories: names(item.categoryIds, terms.categories),
      tags: names(item.tagIds, terms.tags),
      date: item.publishedAt || item.updatedAt || item.createdAt,
      dateLabel: item.status === 'publish' || item.status === 'published' || !item.status ? 'Published' : item.status,
      source: kind === 'native'
        ? 'CMS-authored'
        : (item.legacy && item.legacy.sourceId != null ? 'WP source #' + item.legacy.sourceId : (item.native ? 'Shared CMS content' : 'WordPress-imported')) + (item.edited ? ' · edited' : '')
    });
    const draftRows: Row[] = props.drafts.map((draft) => ({
      key: 'draft:' + draft.id,
      kind: 'draft',
      id: draft.id,
      title: draft.title,
      slug: draft.slug,
      type: draft.type || 'post',
      author: draft.author || props.ownerName,
      categories: draft.categories || [],
      tags: draft.tags || [],
      date: draft.updatedAt || draft.createdAt || null,
      dateLabel: 'Last modified',
      source: 'Local draft · ' + publicationLabel(draft.publicationState || 'draft')
    }));
    const published = [...props.nativePosts.map((item) => fromItem(item, 'native')), ...props.importedItems.map((item) => fromItem(item, 'imported'))];
    published.sort((a, b) => (Date.parse(b.date || '') || 0) - (Date.parse(a.date || '') || 0));
    return [...draftRows, ...published];
  }, [props.drafts, props.nativePosts, props.importedItems, props.ownerName, terms]);

  const counts = useMemo(() => ({
    all: rows.length,
    published: rows.filter((row) => row.kind !== 'draft').length,
    drafts: rows.filter((row) => row.kind === 'draft').length,
    native: rows.filter((row) => row.kind === 'native').length,
    imported: rows.filter((row) => row.kind === 'imported').length
  }), [rows]);

  const filtered = useMemo(() => {
    const q = applied.trim().toLowerCase();
    return rows.filter((row) => (view === 'all'
      || (view === 'published' && row.kind !== 'draft')
      || (view === 'drafts' && row.kind === 'draft')
      || view === row.kind)
      && (!q || (row.title || '').toLowerCase().includes(q) || (row.slug || '').toLowerCase().includes(q)));
  }, [rows, view, applied]);

  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  const visible = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const plural = props.contentType === 'page' ? 'Pages' : 'Posts';
  const allVisibleSelected = visible.length > 0 && visible.every((row) => selected.has(row.key));

  const toggle = (key: string) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const toggleAll = () => setSelected((current) => {
    const next = new Set(current);
    for (const row of visible) { if (allVisibleSelected) next.delete(row.key); else next.add(row.key); }
    return next;
  });
  const applyBulk = () => {
    if (bulk !== 'delete-drafts') return;
    const chosen = rows.filter((row) => selected.has(row.key));
    const drafts = chosen.filter((row) => row.kind === 'draft');
    for (const row of drafts) props.onDeleteDraft(row.id);
    setSelected(new Set());
    const skipped = chosen.length - drafts.length;
    setNotice(drafts.length + ' local draft(s) deleted.' + (skipped ? ' ' + skipped + ' published item(s) were skipped: delete published items one at a time, each needs a QDN publication.' : ''));
  };

  const pagination = (where: 'top' | 'bottom') => (
    <div className="wpa-tablenav__pages">
      <span className="wpa-tablenav__count">{filtered.length} item{filtered.length === 1 ? '' : 's'}</span>
      {pages > 1 ? (
        <span className="wpa-pagination" aria-label={'Pagination ' + where}>
          <button type="button" className="wpa-button-secondary" onClick={() => setPage(1)} disabled={page === 1} aria-label="First page">«</button>
          <button type="button" className="wpa-button-secondary" onClick={() => setPage(page - 1)} disabled={page === 1} aria-label="Previous page">‹</button>
          <span className="wpa-pagination__current">{page} of {pages}</span>
          <button type="button" className="wpa-button-secondary" onClick={() => setPage(page + 1)} disabled={page === pages} aria-label="Next page">›</button>
          <button type="button" className="wpa-button-secondary" onClick={() => setPage(pages)} disabled={page === pages} aria-label="Last page">»</button>
        </span>
      ) : null}
    </div>
  );

  const views: Array<[View, string]> = [['all', 'All'], ['published', 'Published'], ['drafts', 'Local drafts'], ['native', 'CMS-authored'], ['imported', 'Imported']];

  return (
    <div className="wpa-list">
      <ul className="wpa-subsubsub" aria-label={'Filter ' + plural.toLowerCase()}>
        {views.map(([id, label], index) => (
          <li key={id}>
            <button type="button" className={'wpa-button-link' + (view === id ? ' is-current' : '')} aria-pressed={view === id} onClick={() => { setView(id); setPage(1); }}>
              {label} <span className="wpa-count">({counts[id]})</span>
            </button>{index < views.length - 1 ? ' |' : ''}
          </li>
        ))}
      </ul>
      <form className="wpa-search-box" role="search" onSubmit={(event) => { event.preventDefault(); setApplied(query); setPage(1); }}>
        <label className="visually-hidden" htmlFor={'wpa-search-' + props.contentType}>Search {plural}</label>
        <input id={'wpa-search-' + props.contentType} type="search" value={query} onChange={(event) => { setQuery(event.target.value); if (!event.target.value) setApplied(''); }} />
        <button type="submit" className="wpa-button-secondary">Search {plural}</button>
      </form>

      <div className="wpa-tablenav">
        <div className="wpa-tablenav__bulk">
          <label className="visually-hidden" htmlFor={'wpa-bulk-' + props.contentType}>Select bulk action</label>
          <select id={'wpa-bulk-' + props.contentType} value={bulk} onChange={(event) => setBulk(event.target.value)}>
            <option value="">Bulk actions</option>
            <option value="delete-drafts">Delete local drafts</option>
          </select>
          <button type="button" className="wpa-button-secondary" onClick={applyBulk} disabled={!bulk || selected.size === 0}>Apply</button>
        </div>
        {pagination('top')}
      </div>
      {notice ? <p className="admin-message" role="status">{notice}</p> : null}

      <table className="wpa-list-table">
        <thead>
          <tr>
            <td className="wpa-list-table__check"><input type="checkbox" aria-label="Select all" checked={allVisibleSelected} onChange={toggleAll} /></td>
            <th scope="col" className="wpa-list-table__primary">Title</th>
            <th scope="col">Author</th>
            {props.contentType === 'post' ? <th scope="col">Categories</th> : null}
            {props.contentType === 'post' ? <th scope="col">Tags</th> : null}
            <th scope="col">Source</th>
            <th scope="col">Date</th>
          </tr>
        </thead>
        <tbody>
          {visible.length === 0 ? (
            <tr><td colSpan={7} className="wpa-list-table__empty">No {plural.toLowerCase()} found.</td></tr>
          ) : visible.map((row) => {
            const edit = () => (row.kind === 'draft' ? props.onEditDraft(row.id) : row.kind === 'native' ? props.onEditPublished(row.id) : props.onEditImported(row.id));
            const title = row.title || '(no title)';
            return (
              <tr key={row.key} className={selected.has(row.key) ? 'is-selected' : undefined}>
                <th scope="row" className="wpa-list-table__check"><input type="checkbox" aria-label={'Select ' + title} checked={selected.has(row.key)} onChange={() => toggle(row.key)} /></th>
                <td className="wpa-list-table__primary">
                  <strong>
                    <button type="button" className="wpa-row-title" onClick={edit} aria-label={row.kind === 'draft' ? title + ' ' + publicationLabel('draft') : undefined}>{title}</button>
                    {row.kind === 'draft' ? <span className="wpa-post-state"> — Draft</span> : null}
                  </strong>
                  <div className="wpa-row-actions">
                    {row.kind === 'draft' ? (
                      <>
                        <button type="button" className="wpa-button-link" onClick={edit}>Edit</button> |{' '}
                        <button type="button" className="wpa-button-link wpa-button-link--delete" onClick={() => props.onDeleteDraft(row.id)}>Delete draft</button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="wpa-button-link" aria-label={'Edit ' + row.title} onClick={edit}>Edit</button>
                        {props.onDeletePublished ? <> |{' '}<button type="button" className="wpa-button-link wpa-button-link--delete" aria-label={'Delete ' + row.title} onClick={() => props.onDeletePublished!(row.id)}>Delete</button></> : null}
                        {' '}|{' '}<a href={row.type === 'page' ? pageHref(row.slug) : postHref(row.slug)}>View</a>
                      </>
                    )}
                  </div>
                  <div className="wpa-row-slug">/{row.slug || 'no-slug'}</div>
                </td>
                <td>{row.author}</td>
                {props.contentType === 'post' ? <td>{row.categories.length ? row.categories.join(', ') : '—'}</td> : null}
                {props.contentType === 'post' ? <td>{row.tags.length ? row.tags.join(', ') : '—'}</td> : null}
                <td>{row.source}</td>
                <td>{row.dateLabel}<br />{row.date ? formatDate(row.date) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="wpa-tablenav wpa-tablenav--bottom">{pagination('bottom')}</div>
    </div>
  );
}
