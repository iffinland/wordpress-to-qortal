import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef, useState, type MutableRefObject } from 'react';
import { Editor, Node } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { RichTextEditor } from '../src/pages/admin/RichTextEditor';
import { insertBlockAt, moveBlock, trackPosition } from '../src/pages/admin/editor/insertBlock';
import { checkLink } from '../src/pages/admin/editor/LinkPanel';
import { filterItems, slashQuery } from '../src/pages/admin/editor/slashMenu';
import { sanitizeHtml } from '../src/lib/sanitize.js';

const editors: Editor[] = [];
afterEach(() => { cleanup(); editors.splice(0).forEach((editor) => editor.destroy()); });

const Block = Node.create({ name: 'box', group: 'block', atom: true, parseHTML: () => [{ tag: 'figure' }], renderHTML: () => ['figure'] });
const make = (content: string) => { const editor = new Editor({ extensions: [StarterKit, Block], content }); editors.push(editor); return editor; };
const box = (editor: Editor) => editor.schema.nodes.box.create();

describe('insertBlockAt', () => {
  it('splits the paragraph exactly at the cursor and continues after the block', () => {
    const editor = make('<p>onetwo</p><p>three</p>');
    editor.commands.setTextSelection(4);
    insertBlockAt(editor, 4, box(editor));
    expect(editor.getHTML()).toBe('<p>one</p><figure></figure><p>two</p><p>three</p>');
    editor.commands.insertContent('X');
    expect(editor.getHTML()).toContain('<figure></figure><p>Xtwo</p>');
  });
  it('replaces an empty paragraph and leaves a line to write on at the end', () => {
    const editor = make('<p>one</p><p></p>');
    insertBlockAt(editor, 6, box(editor));
    expect(editor.getHTML()).toBe('<p>one</p><figure></figure><p></p>');
  });
  it('puts several blocks one after another', () => {
    const editor = make('<p>onetwo</p>');
    const next = insertBlockAt(editor, 4, box(editor));
    insertBlockAt(editor, next, box(editor));
    expect(editor.getHTML()).toBe('<p>one</p><figure></figure><figure></figure><p>two</p>');
  });
  it('never replaces a block that is selected', () => {
    const editor = make('<figure></figure><p>one</p>');
    editor.commands.setNodeSelection(0);
    insertBlockAt(editor, editor.state.selection.to, box(editor));
    expect(editor.getHTML()).toBe('<figure></figure><figure></figure><p>one</p>');
  });
  it('works in a list item and after a code block', () => {
    const list = make('<ul><li><p>one</p></li></ul>');
    insertBlockAt(list, 3, box(list));
    expect(list.getHTML()).toContain('<figure></figure>');
    const code = make('<pre><code>abcd</code></pre>');
    insertBlockAt(code, 3, box(code));
    expect(code.getHTML()).toBe('<pre><code>abcd</code></pre><figure></figure><p></p>');
  });
  it('follows the place while the user writes before it', () => {
    const editor = make('<p>one</p><p>two</p>');
    const anchor = trackPosition(editor, 9);
    editor.commands.insertContentAt(1, 'long ');
    insertBlockAt(editor, anchor.pos, box(editor));
    anchor.release();
    expect(editor.getHTML()).toBe('<p>long one</p><p>two</p><figure></figure><p></p>');
  });
  it('moves a block past its neighbour and stops at the edges', () => {
    const editor = make('<figure></figure><p>one</p>');
    expect(moveBlock(editor, 0, 1)).toBe(true);
    expect(editor.getHTML()).toBe('<p>one</p><figure></figure>');
    expect(moveBlock(editor, 5, 1)).toBe(false);
  });
});

describe('links', () => {
  it('says what a reader gets and completes a bare web address', () => {
    expect(checkLink('qortal://APP/Corbett')).toMatchObject({ href: 'qortal://APP/Corbett', note: expect.stringMatching(/inside Qortal/) });
    expect(checkLink('example.org/a')).toMatchObject({ href: 'https://example.org/a', note: expect.stringMatching(/clipboard/) });
    expect(checkLink('#/posts').href).toBe('#/posts');
  });
  it.each(['', 'javascript:alert(1)', 'data:text/html,x', 'qortal://', 'qortal://NOPE/x', 'two words', 'word'])('refuses %j', (value) => {
    expect(checkLink(value).href).toBeUndefined();
  });
});

describe('insert menu', () => {
  it('opens for a slash at the start of a line or after a space only', () => {
    const query = (text: string) => { const editor = make('<p>' + text + '</p>'); editor.commands.setTextSelection(text.length + 1); return slashQuery(editor)?.query ?? null; };
    expect(query('/ta')).toBe('ta');
    expect(query('see /')).toBe('');
    expect(query('and/or')).toBeNull();
    expect(query('https://')).toBeNull();
  });
  it('finds an item by any of its words', () => {
    const item = (label: string, words: string) => ({ key: label, label, words, hint: '', icon: '', run: () => undefined });
    expect(filterItems([item('Table', 'grid'), item('Image', 'photo')], 'gr').map((entry) => entry.label)).toEqual(['Table']);
    expect(filterItems([item('File', 'download'), item('Download table', '')], 'down').map((entry) => entry.label)).toEqual(['Download table', 'File']);
  });
});

function Harness(props: { initial: string; target?: MutableRefObject<any>; onHtml?: (html: string) => void }) {
  const [value, setValue] = useState(props.initial);
  return <RichTextEditor value={value} qdnName="QortalDemo" onChange={(html) => { setValue(html); props.onHtml?.(html); }} onInsertMedia={() => undefined} mediaTarget={props.target} />;
}
const instance = () => (document.querySelector('.ProseMirror') as any).editor as Editor;

describe('RichTextEditor', () => {
  it('puts media from the library at the cursor, not at the end', async () => {
    const target = createRef() as MutableRefObject<any>;
    const onHtml = vi.fn();
    render(<Harness initial="<p>first</p><p>last</p>" target={target} onHtml={onHtml} />);
    await waitFor(() => expect(document.querySelector('.ProseMirror')).toBeTruthy());
    act(() => { instance().commands.focus(6); });
    fireEvent.focus(document.querySelector('.ProseMirror')!);
    fireEvent.click(screen.getByRole('button', { name: 'Image' }));
    act(() => { target.current({ url: '/arbitrary/IMAGE/a/b', alt: 'Pic', service: 'IMAGE', identifier: 'b' }); });
    expect(onHtml).toHaveBeenLastCalledWith('<p>first</p><img src="/arbitrary/IMAGE/a/b" alt="Pic"><p>last</p>');
  });

  it('attaches a file in the middle of the text and shows its card there', async () => {
    const onHtml = vi.fn();
    render(<Harness initial="<p>first</p><p>last</p>" onHtml={onHtml} />);
    await waitFor(() => expect(document.querySelector('.ProseMirror')).toBeTruthy());
    fireEvent.focus(document.querySelector('.ProseMirror')!);
    act(() => { instance().commands.setTextSelection(6); });
    fireEvent.click(screen.getByRole('button', { name: 'Attach file' }));
    fireEvent.change(screen.getByLabelText('Attach files'), { target: { files: [new File(['MZ'], 'QMS-setup.exe', { type: 'application/x-msdownload' })] } });
    await screen.findByText(/Attached "QMS-setup.exe"/);
    const html = onHtml.mock.lastCall![0];
    expect(html).toMatch(/^<p>first<\/p><div[^>]*data-kind="program"[^>]*>QMS-setup<\/div><p>last<\/p>$/);
    await waitFor(() => expect(document.querySelector('.editor-block .file-type')!.textContent).toBe('EXE'));
  });

  it('keeps a table through the editor and the sanitizer', async () => {
    const onHtml = vi.fn();
    render(<Harness initial="<p></p>" onHtml={onHtml} />);
    await waitFor(() => expect(document.querySelector('.ProseMirror')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    expect(screen.getByRole('toolbar', { name: 'Table' })).toBeTruthy();
    const clean = sanitizeHtml(onHtml.mock.lastCall![0]);
    const doc = new DOMParser().parseFromString(clean, 'text/html');
    expect(doc.querySelectorAll('tr')).toHaveLength(3);
    expect(doc.querySelectorAll('th')).toHaveLength(3);
    expect(clean).not.toContain('style=');
  });

  it('turns the selected text into a link', async () => {
    const onHtml = vi.fn();
    render(<Harness initial="<p>read this now</p>" onHtml={onHtml} />);
    await waitFor(() => expect(document.querySelector('.ProseMirror')).toBeTruthy());
    act(() => { instance().commands.setTextSelection({ from: 6, to: 10 }); });
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'qortal://APP/Corbett' } });
    expect(screen.getByText('Opens in a new tab inside Qortal.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save link' }));
    expect(onHtml.mock.lastCall![0]).toMatch(/^<p>read <a [^>]*href="qortal:\/\/APP\/Corbett"[^>]*>this<\/a> now<\/p>$/);
  });
});
