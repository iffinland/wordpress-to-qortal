import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode } from 'react';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import { AttachmentNode } from './editor/AttachmentNode';
import { DownloadsNode } from './editor/DownloadsNode';
import { AttachmentEditorContext } from './editor/AttachmentCard';
import { useAttachFiles, type AttachmentStore } from './editor/AttachmentTools';
import { ColorMark } from './editor/ColorMark';
import { ColorPicker } from './editor/ColorPicker';
import { EditorIcon } from './editor/EditorIcons';
import { ImageNode } from './editor/ImageNode';
import { insertBlockAt, trackPosition, type Anchor } from './editor/insertBlock';
import { LinkPanel } from './editor/LinkPanel';
import { DOWNLOAD_TABLE, filterItems, slashQuery, type InsertItem } from './editor/slashMenu';
import { ATTACHMENT_ACCEPT, normalizeAttachmentMeta } from '../../lib/attachments.js';
import type { InsertedMedia } from './MediaPicker';

/** Where a small window opens: just below a position in the text, kept inside the editor. */
function placeBelow(editor: Editor, wrap: HTMLElement | null, pos: number, width: number): CSSProperties {
  try {
    const box = wrap!.getBoundingClientRect();
    const at = editor.view.coordsAtPos(pos);
    return { left: Math.max(4, Math.min(at.left - box.left, box.width - width - 4)), top: at.bottom - box.top + 6 };
  } catch {
    return { left: 4, top: 60 }; // No layout, for example while the editor is hidden.
  }
}

function Floating(props: { editor: Editor; wrap: HTMLElement | null; pos: number; width: number; className: string; children: ReactNode }) {
  const [style, setStyle] = useState<CSSProperties>({ left: 4, top: 60 });
  const { editor, wrap, pos, width } = props;
  useLayoutEffect(() => {
    const place = () => setStyle(placeBelow(editor, wrap, pos, width));
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [editor, wrap, pos, width]);
  return <div className={'editor-floating ' + props.className} style={style}>{props.children}</div>;
}

export function RichTextEditor(props: {
  value: string;
  onChange: (html: string) => void;
  /** Opens the media library; `files` are images dropped or pasted into the text. */
  onInsertMedia: (files?: File[]) => void;
  /** Filled with a function that puts chosen media where the cursor was. */
  mediaTarget?: MutableRefObject<((media: InsertedMedia) => void) | null>;
  qdnName?: string;
  attachmentStore?: AttachmentStore;
  publicNode?: boolean;
}) {
  const [notice, setNotice] = useState<{ message: string; error: boolean }>({ message: '', error: false });
  const [fallbackStore] = useState<AttachmentStore>(() => new Map());
  const store = props.attachmentStore || fallbackStore;
  const [wrap, setWrap] = useState<HTMLDivElement | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState<{ from: number; to: number; href: string } | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashClosed, setSlashClosed] = useState<number | null>(null);
  /** The colour palette takes the focus; the selection bar stays until a click outside it. */
  const [barHeld, setBarHeld] = useState(false);
  /** Until the user has placed the cursor, new content goes to the end, not above the first line. */
  const cursorPlaced = useRef(false);
  const filePlace = useRef<Anchor | null>(null);
  /** The next picked file is the spoken version of the text. */
  const narration = useRef(false);
  const mediaPlace = useRef<Anchor | null>(null);
  const keyHandler = useRef<(event: KeyboardEvent) => boolean>(() => false);
  const filesHandler = useRef<(files: File[], pos: number) => void>(() => undefined);
  const onStatus = (message: string, error?: boolean) => setNotice({ message, error: Boolean(error) });

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] } }),
      Link.configure({ openOnClick: false, autolink: true, protocols: ['http', 'https', 'qortal'], HTMLAttributes: { rel: 'noopener noreferrer' } }),
      ImageNode,
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      ColorMark,
      AttachmentNode,
      DownloadsNode,
      Placeholder.configure({ placeholder: 'Write the post… Type / to insert a table, file, image and more.' })
    ],
    content: props.value || '',
    editorProps: {
      handleKeyDown: (_view, event) => keyHandler.current(event),
      handleDrop: (view, event, _slice, moved) => {
        const files = Array.from((event as DragEvent).dataTransfer?.files || []);
        if (moved || files.length === 0) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: (event as DragEvent).clientX, top: (event as DragEvent).clientY });
        filesHandler.current(files, at ? at.pos : view.state.doc.content.size);
        return true;
      },
      handlePaste: (view, event) => {
        const data = event.clipboardData;
        const files = Array.from(data?.files || []);
        // Word and web pages put a picture of the text next to the text itself; keep the text.
        if (files.length === 0 || (data && data.types.includes('text/html'))) return false;
        event.preventDefault();
        filesHandler.current(files, view.state.selection.to);
        return true;
      }
    },
    onFocus: () => { cursorPlaced.current = true; },
    onUpdate: ({ editor: current }) => props.onChange(current.getHTML())
  });

  useEffect(() => {
    if (editor && props.value !== editor.getHTML()) {
      editor.commands.setContent(props.value || '', false);
    }
  }, [editor, props.value]);

  const attachFiles = useAttachFiles({ editor, qdnName: props.qdnName || '', store, publicNode: Boolean(props.publicNode), onStatus });

  useEffect(() => () => { filePlace.current?.release(); mediaPlace.current?.release(); }, [editor]);

  useEffect(() => {
    if (!barHeld) return undefined;
    const release = (event: Event) => { if (!(event.target as HTMLElement).closest?.('.editor-selection-bar')) setBarHeld(false); };
    document.addEventListener('pointerdown', release);
    return () => document.removeEventListener('pointerdown', release);
  }, [barHeld]);

  const slash = editor && !link ? slashQuery(editor) : null;
  const slashFrom = slash ? slash.from : null;
  const slashText = slash ? slash.query : '';
  useEffect(() => { setSlashIndex(0); if (slashFrom === null) setSlashClosed(null); }, [slashFrom, slashText]);

  if (!editor) return <p className="muted">Loading editor…</p>;

  const cursor = () => (cursorPlaced.current ? editor.state.selection.to : editor.state.doc.content.size);

  const remember = (place: MutableRefObject<Anchor | null>, pos: number) => {
    place.current?.release();
    place.current = trackPosition(editor, pos);
  };

  const openFiles = (spoken = false) => {
    narration.current = spoken;
    // A spoken version belongs above the text.
    remember(filePlace, spoken ? 0 : cursor());
    fileInput.current?.click();
  };
  const openMedia = (files?: File[], pos = cursor()) => { remember(mediaPlace, pos); props.onInsertMedia(files); };

  filesHandler.current = (files, pos) => {
    const images = files.filter((file) => file.type.startsWith('image/'));
    const others = files.filter((file) => !file.type.startsWith('image/'));
    if (images.length > 0) openMedia(images, pos);
    if (others.length > 0) void attachFiles(others, pos);
  };

  if (props.mediaTarget) {
    props.mediaTarget.current = (media) => {
      if (!mediaPlace.current) remember(mediaPlace, cursor());
      const place = mediaPlace.current!;
      const kind = media.service === 'AUDIO' ? 'audio' : media.service === 'VIDEO' ? 'video' : '';
      if (kind) {
        // A published recording gets a player; an <img> could not show it.
        const meta = normalizeAttachmentMeta({ kind, service: media.service, name: media.name || props.qdnName, identifier: media.identifier, filename: media.filename || media.alt, title: media.alt, mime: media.mimeType || '', size: media.size || 0 });
        if (meta && meta.name === props.qdnName) place.pos = insertBlockAt(editor, place.pos, editor.schema.nodes.attachment.create(meta));
        else onStatus('Only recordings published under your own name can be played in a post.', true);
        return;
      }
      if (media.service !== 'IMAGE') { onStatus('Use Attach file to add a document to the text.', true); return; }
      place.pos = insertBlockAt(editor, place.pos, editor.schema.nodes.image.create({ src: media.url, alt: media.alt }));
    };
  }

  const openLink = () => {
    const active = editor.isActive('link');
    if (active) editor.chain().extendMarkRange('link').run();
    const { from, to } = editor.state.selection;
    setLink({ from, to, href: active ? String(editor.getAttributes('link').href || '') : '' });
  };
  const closeLink = () => { setLink(null); editor.commands.focus(); };
  const applyLink = (href: string, text: string) => {
    if (!link) return;
    const chain = editor.chain().focus();
    if (link.from === link.to) {
      chain.insertContentAt(link.from, [{ type: 'text', text: text || href, marks: [{ type: 'link', attrs: { href } }] }, { type: 'text', text: ' ' }]).run();
    } else chain.setTextSelection({ from: link.from, to: link.to }).setLink({ href }).setTextSelection(link.to).run();
    setLink(null);
  };
  const removeLink = () => {
    if (link) editor.chain().focus().setTextSelection({ from: link.from, to: link.to }).unsetLink().run();
    setLink(null);
  };

  /** A table at the very end would leave no place to write below it. */
  const lineBelow = () => {
    const { doc, schema, tr } = editor.state;
    if (doc.lastChild?.type.name === 'table') editor.view.dispatch(tr.insert(doc.content.size, schema.nodes.paragraph.create()));
  };
  const insertTable = () => { editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); lineBelow(); };
  const items: InsertItem[] = [
    { key: 'h2', label: 'Heading', hint: 'Large section title', icon: 'h2', words: 'h2 title', run: () => editor.chain().focus().setHeading({ level: 2 }).run() },
    { key: 'h3', label: 'Small heading', hint: 'Title inside a section', icon: 'h3', words: 'h3 subtitle', run: () => editor.chain().focus().setHeading({ level: 3 }).run() },
    { key: 'image', label: 'Image', hint: 'From this device or QDN', icon: 'image', words: 'picture photo', run: () => openMedia() },
    { key: 'file', label: 'File, audio or video', hint: 'Player or download card', icon: 'attach', words: 'attachment download mp3 mp4 zip pdf program', run: () => openFiles() },
    { key: 'spoken', label: 'Spoken version', hint: 'Your recording of this text', icon: 'audio', words: 'listen read aloud narration voice audio podcast', run: () => openFiles(true) },
    { key: 'table', label: 'Table', hint: 'Three columns with a heading row', icon: 'table', words: 'grid rows columns', run: insertTable },
    { key: 'downloadlist', label: 'Download list', hint: 'Always shows the newest version', icon: 'down', words: 'release program version github files', run: () => { insertBlockAt(editor, editor.state.selection.to, editor.schema.nodes.downloads.create()); } },
    { key: 'downloads', label: 'Download table', hint: 'Windows, macOS and Linux files', icon: 'table', words: 'table release files', run: () => { editor.chain().focus().insertContent(DOWNLOAD_TABLE).run(); lineBelow(); } },
    { key: 'bullets', label: 'Bullet list', hint: '', icon: 'bullets', words: 'unordered', run: () => editor.chain().focus().toggleBulletList().run() },
    { key: 'numbers', label: 'Numbered list', hint: '', icon: 'numbers', words: 'ordered steps', run: () => editor.chain().focus().toggleOrderedList().run() },
    { key: 'quote', label: 'Quote', hint: '', icon: 'quote', words: 'blockquote', run: () => editor.chain().focus().toggleBlockquote().run() },
    { key: 'code', label: 'Code', hint: 'Commands, kept exactly as typed', icon: 'codeblock', words: 'command terminal block', run: () => editor.chain().focus().setCodeBlock().run() },
    { key: 'divider', label: 'Divider', hint: 'Line between sections', icon: 'divider', words: 'line separator rule', run: () => editor.chain().focus().setHorizontalRule().run() }
  ];

  const matches = slash && slashClosed !== slash.from ? filterItems(items, slash.query) : [];
  const menuOpen = Boolean(slash) && matches.length > 0 && editor.isFocused;
  const chosen = Math.min(slashIndex, matches.length - 1);
  const pick = (item: InsertItem) => {
    if (!slash) return;
    editor.chain().focus().deleteRange({ from: slash.from, to: slash.to }).run();
    item.run();
  };
  keyHandler.current = (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') { event.preventDefault(); openLink(); return true; }
    if (!menuOpen || !slash) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      setSlashIndex((chosen + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
      return true;
    }
    if (event.key === 'Enter' || event.key === 'Tab') { pick(matches[chosen]); return true; }
    if (event.key === 'Escape') { setSlashClosed(slash.from); return true; }
    return false;
  };

  // preventDefault on mousedown keeps the text selected while a button is used.
  const button = (icon: string, label: string, action: () => void, active?: boolean, disabled = false) => (
    <button
      type="button"
      key={label}
      className={'editor-toolbar__button' + (active ? ' is-active' : '')}
      aria-label={label}
      title={label}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={action}
      disabled={disabled}
    >
      <EditorIcon name={icon} />
    </button>
  );
  const colors = (
    <ColorPicker
      active={(editor.getAttributes('textColor').color as string) || null}
      onPick={(key) => editor.chain().focus().setTextColor(key).run()}
      onReset={() => editor.chain().focus().unsetTextColor().run()}
    />
  );
  const bold = button('bold', 'Bold', () => editor.chain().focus().toggleBold().run(), editor.isActive('bold'));
  const italic = button('italic', 'Italic', () => editor.chain().focus().toggleItalic().run(), editor.isActive('italic'));
  const linkButton = button('link', 'Link', openLink, editor.isActive('link'));
  const { selection } = editor.state;
  const textSelected = selection instanceof TextSelection && !selection.empty && (editor.isFocused || barHeld) && !link;
  const tableButton = (label: string, action: () => void) => <button type="button" className="editor-table-bar__button" onMouseDown={(event) => event.preventDefault()} onClick={action}>{label}</button>;

  return (
    <div className="editor" ref={setWrap}>
      <div className="editor-toolbar" role="toolbar" aria-label="Formatting">
        <span className="editor-toolbar__group">
          {button('h2', 'Heading', () => editor.chain().focus().toggleHeading({ level: 2 }).run(), editor.isActive('heading', { level: 2 }))}
          {button('h3', 'Small heading', () => editor.chain().focus().toggleHeading({ level: 3 }).run(), editor.isActive('heading', { level: 3 }))}
        </span>
        <span className="editor-toolbar__group">
          {bold}
          {italic}
          {button('strike', 'Strikethrough', () => editor.chain().focus().toggleStrike().run(), editor.isActive('strike'))}
          {colors}
          {linkButton}
        </span>
        <span className="editor-toolbar__group">
          {button('bullets', 'Bullets', () => editor.chain().focus().toggleBulletList().run(), editor.isActive('bulletList'))}
          {button('numbers', 'Numbers', () => editor.chain().focus().toggleOrderedList().run(), editor.isActive('orderedList'))}
          {button('quote', 'Quote', () => editor.chain().focus().toggleBlockquote().run(), editor.isActive('blockquote'))}
          {button('codeblock', 'Code', () => editor.chain().focus().toggleCodeBlock().run(), editor.isActive('codeBlock'))}
        </span>
        <span className="editor-toolbar__group">
          {button('image', 'Image', () => openMedia())}
          {button('attach', 'Attach file', () => openFiles())}
          {button('table', 'Table', insertTable, undefined, editor.isActive('table'))}
          {button('divider', 'Divider', () => editor.chain().focus().setHorizontalRule().run())}
        </span>
        <span className="editor-toolbar__group">
          {button('undo', 'Undo', () => editor.chain().focus().undo().run(), undefined, !editor.can().undo())}
          {button('redo', 'Redo', () => editor.chain().focus().redo().run(), undefined, !editor.can().redo())}
        </span>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ATTACHMENT_ACCEPT}
          className="visually-hidden"
          tabIndex={-1}
          aria-label="Attach files"
          onChange={(event) => {
            // Copy the list first: Android can revoke it after this event.
            const files = Array.from(event.target.files || []);
            event.target.value = '';
            void attachFiles(files, filePlace.current ? filePlace.current.pos : cursor(), { narration: narration.current });
          }}
        />
      </div>
      {editor.isActive('table') ? (
        <div className="editor-table-bar" role="toolbar" aria-label="Table">
          {tableButton('Add row', () => editor.chain().focus().addRowAfter().run())}
          {tableButton('Add column', () => editor.chain().focus().addColumnAfter().run())}
          {tableButton('Delete row', () => editor.chain().focus().deleteRow().run())}
          {tableButton('Delete column', () => editor.chain().focus().deleteColumn().run())}
          {tableButton('Heading row on/off', () => editor.chain().focus().toggleHeaderRow().run())}
          {tableButton('Delete table', () => editor.chain().focus().deleteTable().run())}
        </div>
      ) : null}
      {notice.message ? <p className={'muted attach-notice' + (notice.error ? ' attach-notice--error' : '')} role={notice.error ? 'alert' : 'status'}>{notice.message}</p> : null}
      <AttachmentEditorContext.Provider value={{ store, onStatus }}>
        <EditorContent editor={editor} className="editor__content content-html" />
      </AttachmentEditorContext.Provider>
      {textSelected ? (
        <Floating editor={editor} wrap={wrap} pos={selection.to} width={190} className="editor-selection-bar">
          {bold}{italic}<span onMouseDown={() => setBarHeld(true)}>{colors}</span>{linkButton}
        </Floating>
      ) : null}
      {menuOpen && slash ? (
        <Floating editor={editor} wrap={wrap} pos={slash.from} width={300} className="slash-menu">
          <ul role="listbox" aria-label="Insert">
            {matches.map((item, index) => (
              <li
                key={item.key}
                role="option"
                aria-selected={index === chosen}
                ref={(element) => { if (index === chosen && element && element.scrollIntoView) element.scrollIntoView({ block: 'nearest' }); }}
                onMouseDown={(event) => { event.preventDefault(); pick(item); }}
              >
                <EditorIcon name={item.icon} />
                <span className="slash-menu__label">{item.label}</span>
                {item.hint ? <span className="slash-menu__hint">{item.hint}</span> : null}
              </li>
            ))}
          </ul>
        </Floating>
      ) : null}
      {link ? (
        <Floating editor={editor} wrap={wrap} pos={link.to} width={340} className="editor-link">
          <LinkPanel href={link.href} needsText={link.from === link.to} onApply={applyLink} onRemove={removeLink} onClose={closeLink} />
        </Floating>
      ) : null}
    </div>
  );
}
