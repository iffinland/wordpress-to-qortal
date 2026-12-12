import { formatBytes } from '../lib/attachments.js';
import { rowPercent, summarizeProgress } from '../lib/publishStatus.js';

export interface PublishRow {
  stage: string;
  identifier: string;
  state: string;
  service?: string;
  /** File name or title. */
  label?: string;
  size?: number;
  file?: boolean;
  chunks?: number | null;
  totalChunks?: number | null;
  retry?: boolean;
}

const STAGE_TEXT: Record<string, string> = {
  attachment: 'File', poster: 'Video cover', media: 'Image', content: 'Text', index: 'Post list', overlay: 'Edited post list', search: 'Search',
  sections: 'Page assignments', qtube: 'Q-Tube', subwire: 'Subwire', quitter: 'Quitter', 'crosspost-record': 'Sharing record',
  catalog: 'List', settings: 'Settings'
};
const STATE_TEXT: Record<string, string> = {
  'not-sent': 'waiting', queued: 'waiting', sending: 'sending…', verifying: 'sent, checking…', 'remote-verified': 'published', reused: 'already published',
  ambiguous: 'sent, not confirmed yet', failed: 'not published', declined: 'declined in Qortal Hub'
};

function name(row: PublishRow) {
  const stage = STAGE_TEXT[row.stage];
  const named = row.file || ['attachment', 'media', 'poster'].includes(row.stage);
  return named && row.label ? row.label : stage || row.label || row.stage;
}

function stateText(row: PublishRow) {
  if (row.state !== 'sending') return STATE_TEXT[row.state] || row.state;
  if (row.retry) return 'the node did not answer, trying again…';
  const percent = rowPercent(row);
  if (percent == null) return STATE_TEXT.sending;
  if (percent >= 100) return 'sent, waiting for the node…';
  const size = Number(row.size) || 0;
  return percent + '%' + (size ? ' of ' + formatBytes(size) : '');
}

function Bar(props: { percent: number; label: string }) {
  return (
    <div className="publish-bar" role="progressbar" aria-label={props.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={props.percent}>
      <span style={{ width: props.percent + '%' }} />
    </div>
  );
}

/** What has been sent and checked so far, for every publish window. */
export function PublishProgress(props: { rows: PublishRow[] }) {
  const { rows } = props;
  const summary = summarizeProgress(rows);
  return (
    <div className="publish-status">
      <p className="publish-status__summary">
        <span>Sent <strong>{summary.sent} of {summary.total}</strong></span>
        <span>Checked <strong>{summary.verified} of {summary.total}</strong></span>
      </p>
      <Bar percent={summary.percent} label="Sent to QDN" />
      <ul className="publish-progress" aria-label="Progress per resource">
        {rows.map((row) => {
          const percent = rowPercent(row);
          return (
            <li key={row.stage + row.identifier} data-state={row.state} data-retry={row.retry ? 'true' : undefined}>
              <span className="publish-progress__name">{name(row)}:</span> <span className="publish-progress__state">{stateText(row)}</span>
              {percent != null ? <Bar percent={percent} label={name(row)} /> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
