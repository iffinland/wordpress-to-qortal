import { useState, type ReactNode } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { EditorIcon } from './EditorIcons';
import { moveBlock } from './insertBlock';

/** The bar shown on an image or attachment inside the editor: drag, move, edit, remove. */
export function BlockFrame(props: { view: NodeViewProps; label: string; children: ReactNode; settings: ReactNode }) {
  const { view, label } = props;
  const [open, setOpen] = useState(false);
  const move = (direction: -1 | 1) => { if (typeof view.getPos === 'function') moveBlock(view.editor, view.getPos(), direction); };
  const action = (icon: string, text: string, run: () => void, pressed?: boolean) => (
    <button type="button" className="editor-block__button" title={text} aria-label={text + ': ' + label} aria-expanded={pressed} onClick={run}><EditorIcon name={icon} /></button>
  );
  return (
    <NodeViewWrapper className={'editor-block' + (view.selected ? ' is-selected' : '')}>
      <div className="editor-block__bar" contentEditable={false}>
        <span className="editor-block__handle" data-drag-handle title="Drag to move"><EditorIcon name="drag" /></span>
        {action('up', 'Move up', () => move(-1))}
        {action('down', 'Move down', () => move(1))}
        {action('edit', 'Edit', () => setOpen((value) => !value), open)}
        {action('remove', 'Remove', () => view.deleteNode())}
      </div>
      {open ? <div className="editor-block__settings" contentEditable={false}>{props.settings}</div> : null}
      <div contentEditable={false}>{props.children}</div>
    </NodeViewWrapper>
  );
}
