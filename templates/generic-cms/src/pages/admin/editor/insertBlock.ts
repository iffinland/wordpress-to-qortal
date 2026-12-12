import type { Editor } from '@tiptap/react';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { NodeSelection, TextSelection, type Transaction } from '@tiptap/pm/state';

/** A document position that follows edits made while a file is being read or a picker is open. */
export interface Anchor { pos: number; release: () => void }

export function trackPosition(editor: Editor, pos: number): Anchor {
  const anchor: Anchor = { pos, release: () => { editor.off('transaction', onTransaction); } };
  function onTransaction({ transaction }: { transaction: Transaction }) {
    if (transaction.docChanged) anchor.pos = transaction.mapping.map(anchor.pos);
  }
  editor.on('transaction', onTransaction);
  return anchor;
}

/**
 * Insert a block exactly at `pos`: an empty paragraph is replaced, a paragraph
 * is split at the cursor. Selected content is never overwritten. The cursor
 * moves to the text after the block, unless the user is writing elsewhere.
 * Returns the position after the block, where a next block can follow.
 */
export function insertBlockAt(editor: Editor, pos: number, block: ProseNode): number {
  const { state } = editor;
  const tr = state.tr;
  const wanted = Math.max(0, Math.min(pos, state.doc.content.size));
  const $pos = state.doc.resolve(wanted);
  const follow = state.selection.to === wanted;
  let at = wanted;

  if ($pos.parent.isTextblock) {
    const container = $pos.node(-1);
    const index = $pos.index(-1);
    if ($pos.parent.content.size === 0 && container.canReplaceWith(index, index + 1, block.type)) {
      at = $pos.before();
      tr.delete(at, $pos.after());
    } else if ($pos.parentOffset === 0 && $pos.parent.content.size > 0) {
      at = $pos.before();
    } else if ($pos.parentOffset === $pos.parent.content.size || $pos.parent.type.spec.code) {
      at = $pos.after();
    } else {
      tr.split(wanted);
      at = wanted + 1;
    }
  }
  // Move outwards when the place does not accept a block, such as before the first paragraph of a list item.
  for (let $at = tr.doc.resolve(at); $at.depth > 0 && !$at.parent.canReplaceWith($at.index(), $at.index(), block.type); $at = tr.doc.resolve(at)) {
    at = $at.after();
  }
  tr.insert(at, block);

  const end = at + block.nodeSize;
  const next = tr.doc.resolve(end).nodeAfter;
  if (!next || !next.isTextblock) tr.insert(end, state.schema.nodes.paragraph.create());
  if (follow) tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView();
  editor.view.dispatch(tr);
  return end + 1;
}

/** Swap a block with its neighbour inside the same parent. */
export function moveBlock(editor: Editor, pos: number, direction: -1 | 1): boolean {
  const { state } = editor;
  const node = state.doc.nodeAt(pos);
  if (!node) return false;
  const $pos = state.doc.resolve(pos);
  const index = $pos.index() + direction;
  if (index < 0 || index >= $pos.parent.childCount) return false;
  const neighbour = $pos.parent.child(index);
  const target = direction < 0 ? pos - neighbour.nodeSize : pos + neighbour.nodeSize;
  const tr = state.tr.delete(pos, pos + node.nodeSize).insert(target, node);
  editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, target)).scrollIntoView());
  return true;
}
