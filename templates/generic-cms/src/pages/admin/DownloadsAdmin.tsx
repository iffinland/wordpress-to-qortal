import { useEffect, useRef, useState } from 'react';
import type { DownloadFile, DownloadProject, DownloadRelease, ViewerIdentity } from '../../types';
import { StateNotice } from '../../components/StateNotice';
import { ScreenTitle } from './AdminShell';
import { CatalogDialog } from './CatalogDialog';
import { captureFile } from './captureFile';
import { useCatalogAdmin } from './useCatalogAdmin';
import { DOWNLOADS, normalizeDownloadFile } from '../../lib/downloads.js';
import { withItem, withoutItem } from '../../lib/siteCatalog.js';
import { ATTACHMENT_ACCEPT, formatBytes, isPublicGatewayUrl } from '../../lib/attachments.js';
import { getTrustedNodeUrl } from '../../lib/qortal.js';

const SYSTEMS = ['Windows', 'macOS', 'Linux', 'Android', 'Qortal Hub', 'All systems'];
const emptyRelease = (): DownloadRelease => ({ id: 'release-' + Date.now().toString(36), version: '', date: new Date().toISOString().slice(0, 10), notes: '', files: [] });
const emptyProject = (): DownloadProject => ({ id: 'download-' + Date.now().toString(36), slug: '', title: '', description: '', releases: [], updatedAt: '' });

/** Programs and files with versions. Every page with a download list shows the newest one by itself. */
export function DownloadsAdmin(props: { identity: ViewerIdentity; name: string; siteId: string; deployment?: any; onRefresh: () => void }) {
  const admin = useCatalogAdmin<DownloadProject>({ kind: DOWNLOADS, ...props });
  const [project, setProject] = useState<DownloadProject | null>(null);
  const [release, setRelease] = useState<DownloadRelease | null>(null);
  /** Files picked on this screen, by identifier, waiting for publication. */
  const [pending, setPending] = useState<Record<string, any>>({});
  const [webLink, setWebLink] = useState('');
  const [notice, setNotice] = useState<{ text: string; error: boolean }>({ text: '', error: false });
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => () => { generation.current += 1; }, []);

  const open = (next: DownloadProject | null, edit: DownloadRelease | null = null) => {
    generation.current += 1;
    setProject(next); setRelease(edit); setPending({}); setWebLink(''); setBusy(false); setNotice({ text: '', error: false });
  };
  const changeRelease = (patch: Partial<DownloadRelease>) => setRelease((current) => (current ? { ...current, ...patch } : current));
  const addFile = (file: DownloadFile) => setRelease((current) => (current ? { ...current, files: [...current.files.filter((entry) => !file.identifier || entry.identifier !== file.identifier), file] } : current));
  const editFile = (index: number, patch: Partial<DownloadFile>) => setRelease((current) => (current ? { ...current, files: current.files.map((file, at) => (at === index ? { ...file, ...patch } : file)) } : current));

  const pick = async (files: File[]) => {
    const current = generation.current;
    const failed: string[] = [];
    setBusy(true);
    for (const file of files) {
      try {
        const { capture, resource } = await captureFile(file, { publicNode: isPublicGatewayUrl(getTrustedNodeUrl()), onProgress: (text) => { if (current === generation.current) setNotice({ text, error: false }); } });
        if (current !== generation.current) return;
        setPending((known) => ({ ...known, [capture.identifier]: resource }));
        addFile(normalizeDownloadFile({ ...capture, name: props.name }) as DownloadFile);
      } catch (error) { failed.push(error instanceof Error ? error.message : String(error)); }
    }
    if (current !== generation.current) return;
    setBusy(false);
    setNotice(failed.length ? { text: failed.join(' '), error: true } : { text: 'The files are ready. They are published together with this version.', error: false });
  };
  const addLink = () => {
    const file = normalizeDownloadFile({ url: webLink.trim() }) as DownloadFile | null;
    if (!file) { setNotice({ text: 'Paste a full https:// address of a file.', error: true }); return; }
    addFile(file); setWebLink(''); setNotice({ text: '', error: false });
  };

  const publish = () => {
    if (!project) return;
    if (!project.title.trim()) { setNotice({ text: 'Give it a name.', error: true }); return; }
    if (release && !release.version.trim()) { setNotice({ text: 'Write the version number.', error: true }); return; }
    if (release && release.files.length === 0) { setNotice({ text: 'Add at least one file.', error: true }); return; }
    const releases = !release ? project.releases
      : project.releases.some((entry) => entry.id === release.id) ? project.releases.map((entry) => (entry.id === release.id ? release : entry)) : [release, ...project.releases];
    const item = { ...project, releases, updatedAt: new Date().toISOString() };
    const resources = (release ? release.files : []).map((file) => pending[file.identifier]).filter(Boolean);
    admin.ask({
      title: 'Publish downloads',
      summary: [item.title + (release ? ', version ' + release.version : ''), ...(release ? release.files.map((file) => file.filename + (pending[file.identifier] ? ' (' + formatBytes(file.size) + ')' : file.identifier ? ' (already on QDN)' : ' (web link)')) : []), 'The download list of this site'],
      change: withItem(item), resources, done: 'Every page with a download list shows this now.'
    });
  };
  const remove = (item: DownloadProject) => admin.ask({
    title: 'Remove these downloads', summary: [item.title, 'It disappears from all pages. The files stay on QDN, because QDN files cannot be deleted.'],
    change: withoutItem(item.id), resources: [], done: 'Removed.'
  });

  return (
    <section aria-labelledby="downloads-admin-title">
      <ScreenTitle id="downloads-admin-title" title={!project ? 'Downloads' : project.title || 'Add New Download'} action={project ? undefined : { label: 'Add New Download', onClick: () => open(emptyProject(), emptyRelease()) }} />
      {admin.loadState === 'error' ? <><StateNotice state="error" title="The download list could not be read" message={admin.message} /><button type="button" className="button" onClick={admin.reload}>Try again</button></> : null}
      {admin.loadState === 'loading' ? <p className="wpa-muted">Reading the download list...</p> : null}
      {admin.loadState === 'ready' && !project ? (
        <>
          <p className="wpa-muted">Add a program or file once. A page shows it through a download list: write <strong>/download</strong> in the page editor, or start a new page with the download page layout. After each new version here, those pages are current by themselves.</p>
          <table className="wpa-list-table">
            <thead><tr><th scope="col" className="wpa-list-table__primary">Name</th><th scope="col">Newest version</th><th scope="col" className="wpa-num">Files</th></tr></thead>
            <tbody>
              {admin.items.length === 0 ? <tr><td colSpan={3} className="wpa-list-table__empty">No downloads yet.</td></tr> : admin.items.map((item) => (
                <tr key={item.id}>
                  <td className="wpa-list-table__primary">
                    <strong><button type="button" className="wpa-button-link wpa-row-title" onClick={() => open(item)}>{item.title}</button></strong>
                    <div className="wpa-row-actions">
                      <button type="button" className="wpa-button-link" aria-label={'Add a version of ' + item.title} onClick={() => open(item, emptyRelease())}>Add version</button> |{' '}
                      <button type="button" className="wpa-button-link" aria-label={'Edit ' + item.title} onClick={() => open(item)}>Edit</button> |{' '}
                      <button type="button" className="wpa-button-link wpa-button-link--delete" aria-label={'Remove ' + item.title} onClick={() => remove(item)}>Remove</button>
                    </div>
                  </td>
                  <td>{item.releases[0] ? item.releases[0].version : '—'}</td>
                  <td className="wpa-num">{item.releases[0] ? item.releases[0].files.length : 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
      {project ? (
        <div className="catalog-form">
          <label>Name<input value={project.title} maxLength={120} placeholder="For example the name of the program" onChange={(event) => setProject({ ...project, title: event.target.value })} /></label>
          <label>Short description (optional)<textarea rows={2} maxLength={1000} value={project.description} onChange={(event) => setProject({ ...project, description: event.target.value })} /></label>
          {!release ? (
            <fieldset>
              <legend>Versions</legend>
              {project.releases.map((entry) => (
                <p key={entry.id} className="catalog-form__row">
                  <strong>{entry.version}</strong> {entry.files.length} file(s)
                  <button type="button" className="wpa-button-link" aria-label={'Edit version ' + entry.version} onClick={() => setRelease({ ...entry, date: entry.date.slice(0, 10) })}>Edit</button>
                  <button type="button" className="wpa-button-link wpa-button-link--delete" aria-label={'Remove version ' + entry.version} onClick={() => setProject({ ...project, releases: project.releases.filter((other) => other.id !== entry.id) })}>Remove</button>
                </p>
              ))}
              <button type="button" className="wpa-button-secondary" onClick={() => setRelease(emptyRelease())}>Add version</button>
            </fieldset>
          ) : (
            <fieldset>
              <legend>Version</legend>
              <label>Version number<input value={release.version} maxLength={60} placeholder="1.0.0" onChange={(event) => changeRelease({ version: event.target.value })} /></label>
              <label>Date<input type="date" value={release.date} onChange={(event) => changeRelease({ date: event.target.value })} /></label>
              <label>What is new (optional)<textarea rows={4} maxLength={3000} value={release.notes} onChange={(event) => changeRelease({ notes: event.target.value })} /></label>
              {release.files.map((file, index) => (
                <p key={file.identifier + file.url} className="catalog-form__row">
                  <strong>{file.filename}</strong>{file.size ? ' ' + formatBytes(file.size) : ''}{file.identifier ? '' : ' (web link)'}
                  <label>System<input list="download-systems" maxLength={40} aria-label={'System for ' + file.filename} value={file.system} onChange={(event) => editFile(index, { system: event.target.value })} /></label>
                  <button type="button" className="wpa-button-link wpa-button-link--delete" aria-label={'Remove ' + file.filename} onClick={() => changeRelease({ files: release.files.filter((_, at) => at !== index) })}>Remove</button>
                </p>
              ))}
              <datalist id="download-systems">{SYSTEMS.map((name) => <option key={name} value={name} />)}</datalist>
              <label>Add files<input type="file" multiple accept={ATTACHMENT_ACCEPT} disabled={busy} onChange={(event) => { const files = Array.from(event.target.files || []); event.target.value = ''; void pick(files); }} /></label>
              <label>Or add a web link, for example to a GitHub release file<input value={webLink} placeholder="https://…" onChange={(event) => setWebLink(event.target.value)} /></label>
              <button type="button" className="wpa-button-secondary" disabled={!webLink.trim()} onClick={addLink}>Add link</button>
              <p className="wpa-muted">Files are downloaded inside Qortal. A web link can only be copied, because web pages do not open inside Qortal.</p>
            </fieldset>
          )}
          {notice.text ? <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'catalog-form__error' : ''}>{notice.text}</p> : null}
          <p className="catalog-form__actions">
            <button type="button" className="button" disabled={busy} onClick={publish}>Publish</button>
            <button type="button" className="wpa-button-secondary" onClick={() => open(null)}>Cancel</button>
          </p>
        </div>
      ) : null}
      <CatalogDialog admin={admin} name={props.name} onDone={() => open(null)} />
    </section>
  );
}
