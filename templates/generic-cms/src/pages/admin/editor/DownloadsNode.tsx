import { useContext, useEffect, useState } from 'react';
import { Node, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { DownloadList, loadDownloadBlock } from '../../../components/DownloadList';
import { SiteContext } from '../../../components/SiteContext';
import { REGISTRY_IDENTITY } from '../../../../../../lib/update/registry.js';
import { downloadBlockAttributes, downloadBlockFromElement, normalizeDownloadBlock } from '../../../lib/downloads.js';
import type { DownloadBlock, DownloadProject } from '../../../types';
import { BlockFrame } from './BlockFrame';

/** The download list as readers see it, with its source under Edit. */
function DownloadsCard(view: NodeViewProps) {
  const site = useContext(SiteContext);
  const block = (normalizeDownloadBlock(view.node.attrs) || normalizeDownloadBlock({})) as DownloadBlock;
  const [projects, setProjects] = useState<DownloadProject[]>([]);
  const [name, setName] = useState(block.name);
  const [identifier, setIdentifier] = useState(block.identifier);
  const { source, name: listName, identifier: listIdentifier } = block;
  // Every program of the source, to choose one from.
  useEffect(() => {
    let cancelled = false;
    loadDownloadBlock({ source, item: '', name: listName, identifier: listIdentifier }, site)
      .then((found) => { if (!cancelled) setProjects(found); }).catch(() => { if (!cancelled) setProjects([]); });
    return () => { cancelled = true; };
  }, [site, source, listName, listIdentifier]);
  const follow = (nextName: string, nextIdentifier: string) => {
    setName(nextName); setIdentifier(nextIdentifier);
    view.updateAttributes({ source: 'qdn', item: '', name: nextName.trim(), identifier: nextIdentifier.trim() });
  };
  return (
    <BlockFrame
      view={view}
      label="download list"
      settings={(
        <>
          <label>Files come from
            <select value={source} onChange={(event) => view.updateAttributes({ source: event.target.value, item: '', name: '', identifier: '' })}>
              <option value="site">Files I add in Admin → Media → Downloads</option>
              <option value="qdn">A release list on QDN (updates by itself)</option>
            </select>
          </label>
          {source === 'qdn' ? (
            <>
              <label>Name of the publisher<input value={name} onChange={(event) => setName(event.target.value)} /></label>
              <label>Identifier<input value={identifier} onChange={(event) => setIdentifier(event.target.value)} /></label>
              <p>
                <button type="button" className="button button--ghost" onClick={() => follow(name, identifier)}>Use this list</button>{' '}
                <button type="button" className="button button--ghost" onClick={() => follow(REGISTRY_IDENTITY.name, REGISTRY_IDENTITY.identifier)}>Use the Qortal Migration Studio list</button>
              </p>
              <p className="muted">The list must use the format qms-update-registry@1. GitHub itself cannot be read from inside Qortal.</p>
            </>
          ) : null}
          <label>Show
            <select value={block.item} onChange={(event) => view.updateAttributes({ item: event.target.value })}>
              <option value="">Everything</option>
              {block.item && !projects.some((project) => project.id === block.item) ? <option value={block.item}>{block.item}</option> : null}
              {projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
            </select>
          </label>
        </>
      )}
    >
      <DownloadList block={block} />
    </BlockFrame>
  );
}

export const DownloadsNode = Node.create({
  name: 'downloads',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return { source: { default: 'site' }, item: { default: '' }, name: { default: '' }, identifier: { default: '' } };
  },
  parseHTML() {
    return [{ tag: 'div[data-qms-downloads]', getAttrs: (element) => downloadBlockFromElement(element as HTMLElement) || false }];
  },
  renderHTML({ node }) {
    return ['div', downloadBlockAttributes(normalizeDownloadBlock(node.attrs) || normalizeDownloadBlock({})), 'Downloads'];
  },
  addNodeView() { return ReactNodeViewRenderer(DownloadsCard); }
});
