import type { Editor } from '@tiptap/react';

export interface InsertItem { key: string; label: string; hint: string; icon: string; words: string; run: () => void }

/** The "/word" directly before the cursor, at the start of a line or after a space. */
export function slashQuery(editor: Editor): { from: number; to: number; query: string } | null {
  const { selection } = editor.state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if (!$from.parent.isTextblock || $from.parent.type.spec.code) return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼');
  const match = /(?:^|\s)\/([\p{L}\d]{0,20})$/u.exec(before);
  if (!match) return null;
  return { from: $from.pos - match[1].length - 1, to: $from.pos, query: match[1].toLowerCase() };
}

/** Items whose own name matches come before items found by a related word. */
export function filterItems(items: InsertItem[], query: string) {
  if (!query) return items;
  const starts = (text: string) => text.toLowerCase().split(/[\s,]+/).some((word) => word.startsWith(query));
  const named = items.filter((item) => starts(item.label));
  return [...named, ...items.filter((item) => !named.includes(item) && starts(item.words))];
}

const cell = (type: string, text: string) => ({ type, content: [{ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) }] });
const row = (type: string, texts: string[]) => ({ type: 'tableRow', content: texts.map((text) => cell(type, text)) });

/** A ready table for a download page: attach one file into each cell of the last column. */
export const DOWNLOAD_TABLE = {
  type: 'table',
  content: [
    row('tableHeader', ['System', 'Version', 'Download']),
    row('tableCell', ['Windows', '', '']),
    row('tableCell', ['macOS', '', '']),
    row('tableCell', ['Linux', '', ''])
  ]
};
