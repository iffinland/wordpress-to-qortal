import { StateNotice } from '../../../components/StateNotice';

export type EditorPublishState = 'idle' | 'publishing' | 'verifying' | 'verified' | 'partial' | 'ambiguous' | 'failed';

export function PublishBar(props: {
  state: EditorPublishState;
  message: string;
  dirty: boolean;
  sourceKindLabel: string;
  /** True while the publish dialog is open; it shows the status itself. */
  dialogOpen?: boolean;
  onLeave: () => void;
  onSaveDraft: () => void;
  onPreview: () => void;
  onPublish: () => void;
}) {
  return (
    <>
      <div className="admin-toolbar">
        <button type="button" className="button button--ghost" onClick={props.onLeave}>← All posts</button>
        <button type="button" className="button button--ghost" onClick={props.onSaveDraft}>Save draft</button>
        <button type="button" className="button button--ghost" onClick={props.onPreview}>Preview</button>
        <button type="button" className="button" onClick={props.onPublish} disabled={props.state === 'publishing' || props.state === 'verifying'}>Publish post…</button>
      </div>
      <p className="editor-source-kind" role="status">{props.sourceKindLabel}</p>
      {props.message && !props.dialogOpen ? <p className="admin-message" role="status" aria-live="polite">{props.message}</p> : null}
      {props.dirty ? <p className="preview-banner" role="status">Unsaved changes — save a local draft or publish. A local draft is not a published update.</p> : null}

      {!props.dialogOpen && props.state === 'ambiguous' ? <StateNotice state="partial" title="Publication unconfirmed" message={props.message + ' To check it again, choose Publish again; what has arrived is not sent twice.'} /> : null}
      {!props.dialogOpen && props.state === 'partial' ? <StateNotice state="partial" title="Published, search index pending" message={props.message} /> : null}
      {!props.dialogOpen && props.state === 'failed' ? <StateNotice state="error" title="Not published" message={props.message} /> : null}
      {!props.dialogOpen && props.state === 'verified' ? <StateNotice state="partial" title="Published and verified" message={props.message} /> : null}
    </>
  );
}


/** Status messages of the edit screen, shown above the editing area. */
export function PublishNotices(props: { state: EditorPublishState; message: string; dirty: boolean; dialogOpen?: boolean }) {
  return (
    <>
      {props.message && !props.dialogOpen ? <p className="admin-message" role="status" aria-live="polite">{props.message}</p> : null}
      {props.dirty ? <p className="preview-banner" role="status">Unsaved changes — save a local draft or publish. A local draft is not a published update.</p> : null}
      {!props.dialogOpen && props.state === 'ambiguous' ? <StateNotice state="partial" title="Publication unconfirmed" message={props.message + ' To check it again, choose Publish again; what has arrived is not sent twice.'} /> : null}
      {!props.dialogOpen && props.state === 'partial' ? <StateNotice state="partial" title="Published, search index pending" message={props.message} /> : null}
      {!props.dialogOpen && props.state === 'failed' ? <StateNotice state="error" title="Not published" message={props.message} /> : null}
      {!props.dialogOpen && props.state === 'verified' ? <StateNotice state="partial" title="Published and verified" message={props.message} /> : null}
    </>
  );
}

/** The Publish box of the edit screen sidebar. */
export function PublishBox(props: {
  state: EditorPublishState;
  sourceKindLabel: string;
  published: boolean;
  isPage: boolean;
  onLeave: () => void;
  onSaveDraft: () => void;
  onPreview: () => void;
  onPublish: () => void;
}) {
  return (
    <div className="wpa-submitbox">
      <div className="wpa-minor-publishing">
        <div className="wpa-minor-publishing__actions">
          <button type="button" className="wpa-button-secondary" onClick={props.onSaveDraft}>Save draft</button>
          <button type="button" className="wpa-button-secondary" onClick={props.onPreview}>Preview</button>
        </div>
        <div className="wpa-misc-pub">Status: <strong>{props.published ? 'Published' : 'Draft'}</strong></div>
        <div className="wpa-misc-pub">Visibility: <strong>Public</strong></div>
        <div className="wpa-misc-pub editor-source-kind" role="status">{props.sourceKindLabel}</div>
      </div>
      <div className="wpa-major-publishing">
        <button type="button" className="wpa-button-link" onClick={props.onLeave}>{props.isPage ? '← All pages' : '← All posts'}</button>
        <button type="button" className="wpa-button-primary" onClick={props.onPublish} disabled={props.state === 'publishing' || props.state === 'verifying'}>{props.isPage ? 'Publish page…' : 'Publish post…'}</button>
      </div>
    </div>
  );
}
