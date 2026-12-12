import { dismissPublication, useBackgroundPublications } from '../lib/publicationActivity';

/** Result of publications that are checked after their window was closed. */
export function PublicationActivity() {
  const jobs = useBackgroundPublications();
  if (!jobs.length) return null;
  return (
    <div className="publication-activity">
      {jobs.map((job) => (
        <div key={job.id} className="state-notice publication-activity__item" data-state={job.state} role={job.state === 'problem' ? 'alert' : 'status'}>
          <strong className="state-notice__title">
            {job.title}: {job.state === 'running' ? (job.published ? 'published, checking…' : 'publishing…') : job.state === 'done' ? 'published and checked' : 'not confirmed yet'}
          </strong>
          <p className="state-notice__message">
            {job.state === 'running' ? 'Checked ' + job.verified + ' of ' + job.total + '. You can go on working.' : job.message}
          </p>
          {job.state !== 'running' ? <button type="button" className="button button--ghost" onClick={() => dismissPublication(job.id)}>Dismiss</button> : null}
        </div>
      ))}
    </div>
  );
}
