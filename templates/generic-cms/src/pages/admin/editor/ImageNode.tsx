import Image from '@tiptap/extension-image';
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { BlockFrame } from './BlockFrame';

function ImageBlock(view: NodeViewProps) {
  const alt = String(view.node.attrs.alt || '');
  return (
    <BlockFrame
      view={view}
      label={alt || 'image'}
      settings={(
        <label>Description (read aloud to people who cannot see the image)
          <input value={alt} maxLength={300} onChange={(event) => view.updateAttributes({ alt: event.target.value })} />
        </label>
      )}
    >
      <img src={view.node.attrs.src} alt={alt} title={view.node.attrs.title || undefined} draggable={false} />
    </BlockFrame>
  );
}

/** The stored HTML stays a plain <img>; only the editor shows the bar. */
export const ImageNode = Image.extend({
  draggable: true,
  addNodeView() { return ReactNodeViewRenderer(ImageBlock); }
}).configure({ inline: false, allowBase64: false });
