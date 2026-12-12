import { useContext, useEffect, useState } from 'react';
import { fetchQdnResource } from '../lib/qortal.js';
import { copyText } from '../lib/clipboard.js';
import { extensionOf, formatBytes } from '../lib/attachments.js';
import { preferQdnCopies, projectsFromRegistry } from '../lib/downloads.js';
import { refUrl } from '../lib/siteCatalog.js';
import { descriptionHtml } from '../lib/videos.js';
import { sanitizeHtml } from '../lib/sanitize.js';
import { formatDate } from '../lib/text.js';
import { FileTypeIcon } from './AttachmentIcons';
import { ChecksumButton, DownloadLink, type AttachmentMeta } from './AttachmentView';
import { SiteContext } from './SiteContext';
import type { DownloadBlock, DownloadFile, DownloadProject, DownloadRelease } from '../types';

/** Reads the projects a block shows: this site's own, or a release list on QDN. */
export async function loadDownloadBlock(block: DownloadBlock, site: { siteName: string; loadDownloads: () => Promise<DownloadProject[]> }): Promise<DownloadProject[]> {
  let projects: DownloadProject[];
  if (block.source === 'qdn') {
    if (!block.name || !block.identifier) return [];
    const document = await fetchQdnResource({ service: 'DOCUMENT', name: block.name, identifier: block.identifier });
    const found = projectsFromRegistry(document) as DownloadProject[] | null;
    if (!found) throw new Error('This resource is not a release list.');
    projects = found;
  } else projects = await site.loadDownloads();
  const chosen = block.item ? projects.filter((project) => project.id === block.item) : projects;
  return Promise.all(chosen.map((project) => preferQdnCopies(project, site.siteName) as Promise<DownloadProject>));
}

function WebLink(props: { url: string; filename: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <>
      <button type="button" className="button button--ghost" aria-label={'Copy the link to ' + props.filename} onClick={() => { void copyText(props.url).then(setCopied); }}>Copy link</button>
      {copied === null ? null : <span className="attachment__status" role="status">{copied ? 'Link copied. Open it in your web browser.' : 'Copy it by hand: ' + props.url}</span>}
    </>
  );
}

function Files(props: { files: DownloadFile[] }) {
  return (
    <ul className="downloads__files">
      {props.files.map((file) => (
        <li key={file.identifier + file.url + file.filename}>
          <FileTypeIcon kind="program" ext={extensionOf(file.filename)} />
          <span className="downloads__file">
            <strong>{file.system || file.filename}</strong>
            <span className="attachment__meta">{file.system ? file.filename : ''}{file.size ? (file.system ? ' · ' : '') + formatBytes(file.size) : ''}</span>
          </span>
          <span className="attachment__actions">
            {file.identifier
              ? <DownloadLink meta={{ ...file, kind: 'program', title: file.filename, poster: '', preview: null } as AttachmentMeta} url={refUrl(file)} label="Download" local={false} />
              : <WebLink url={file.url} filename={file.filename} />}
            {file.sha256 ? <ChecksumButton sha256={file.sha256} /> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Release(props: { release: DownloadRelease }) {
  const { release } = props;
  return (
    <>
      {release.notes ? <div className="downloads__notes" dangerouslySetInnerHTML={{ __html: sanitizeHtml(descriptionHtml(release.notes)) }} /> : null}
      {release.files.length ? <Files files={release.files} /> : <p className="muted">This version has no files yet.</p>}
    </>
  );
}

const heading = (release: DownloadRelease) => 'Version ' + release.version + (release.date ? ' · ' + formatDate(release.date) : '');

export function DownloadList(props: { block: DownloadBlock }) {
  const site = useContext(SiteContext);
  const { source, item, name, identifier } = props.block;
  const [state, setState] = useState<{ phase: 'loading' | 'ready' | 'error'; projects: DownloadProject[] }>({ phase: 'loading', projects: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setState({ phase: 'loading', projects: [] });
    loadDownloadBlock({ source, item, name, identifier }, site)
      .then((projects) => { if (!cancelled) setState({ phase: 'ready', projects }); })
      .catch(() => { if (!cancelled) setState({ phase: 'error', projects: [] }); });
    return () => { cancelled = true; };
  }, [source, item, name, identifier, site, attempt]);

  if (state.phase === 'loading') return <p className="downloads downloads--note" role="status">Loading downloads…</p>;
  if (state.phase === 'error') return <p className="downloads downloads--note" role="alert">The downloads could not be loaded. <button type="button" className="button button--ghost" onClick={() => setAttempt((value) => value + 1)}>Try again</button></p>;
  const shown = state.projects.filter((project) => project.releases.length > 0);
  if (shown.length === 0) return <p className="downloads downloads--note">There is nothing to download yet.</p>;
  return (
    <div className="downloads">
      {shown.map((project) => {
        const [latest, ...older] = project.releases;
        return (
          <section key={project.id} className="downloads__project" aria-label={project.title}>
            <h3>{project.title}</h3>
            {project.description ? <p>{project.description}</p> : null}
            <p className="downloads__version">{heading(latest)}</p>
            <Release release={latest} />
            <p className="attachment__warning">Open a program only if you trust the publisher.</p>
            {older.length ? (
              <details>
                <summary>Older versions ({older.length})</summary>
                {older.map((release) => <div key={release.id} className="downloads__older"><p className="downloads__version">{heading(release)}</p><Release release={release} /></div>)}
              </details>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
