import type { CmsDataset, ViewerIdentity } from '../../types';
import { StateNotice } from '../../components/StateNotice';
import { adminHref, postHref } from '../../lib/routes.js';
import { formatDate } from '../../lib/text.js';
import { ScreenTitle } from './AdminShell';

function Box(props: { title: string; id: string; children: React.ReactNode }) {
  return (
    <section className="wpa-postbox" aria-labelledby={props.id}>
      <h2 id={props.id} className="wpa-postbox__title">{props.title}</h2>
      <div className="wpa-postbox__inside">{props.children}</div>
    </section>
  );
}

/** Dashboard: a welcome panel, catalog counts, recent activity and status. */
export function AdminDashboard(props: {
  dataset: CmsDataset | null;
  loading?: boolean;
  identity: ViewerIdentity;
  onRefresh: () => void;
}) {
  const dataset = props.dataset;
  const posts = dataset ? dataset.posts : [];
  const pages = dataset ? dataset.pages : [];
  const recent = posts.slice(0, 6);
  const plural = (count: number, one: string, many: string) => count + ' ' + (count === 1 ? one : many);

  return (
    <>
      <ScreenTitle title="Dashboard" />
      <div className="wpa-welcome">
        <h2>Welcome to your site administration</h2>
        <p className="wpa-welcome__about">Everything you publish here is signed by your account and stored on Qortal QDN.</p>
        <div className="wpa-welcome__columns">
          <div>
            <h3>Get started</h3>
            <a className="wpa-button-primary wpa-button-hero" href={adminHref('post-new')}>Write a new post</a>
          </div>
          <div>
            <h3>Next steps</h3>
            <ul>
              <li><a href={adminHref('page-new')}>Add a page</a></li>
              <li><a href={adminHref('media')}>Browse the media library</a></li>
              <li><a href="#/">View your site</a></li>
            </ul>
          </div>
          <div>
            <h3>More actions</h3>
            <ul>
              <li><a href={adminHref('menus')}>Manage menus</a></li>
              <li><a href={adminHref('categories')}>Organize categories</a></li>
              <li><a href={adminHref('settings')}>Edit site settings</a></li>
            </ul>
          </div>
        </div>
      </div>

      <div className="wpa-dashboard">
        <div className="wpa-dashboard__col">
          <Box title="At a Glance" id="wpa-glance">
            {!dataset ? (
              <p>{props.loading ? 'Reading the published catalog…' : 'No published catalog is available yet.'}</p>
            ) : (
              <ul className="wpa-glance">
                <li><a href={adminHref('editor')}>{dataset.availability.posts ? plural(posts.length, 'Post', 'Posts') : 'Posts unavailable'}</a></li>
                <li><a href={adminHref('pages')}>{dataset.availability.pages ? plural(pages.length, 'Page', 'Pages') : 'Pages unavailable'}</a></li>
                <li><a href={adminHref('categories')}>{plural(dataset.categories.length, 'Category', 'Categories')}</a></li>
                <li><a href={adminHref('tags')}>{plural(dataset.tags.length, 'Tag', 'Tags')}</a></li>
                <li><a href={adminHref('media')}>{plural(dataset.media.length, 'Media item', 'Media items')}</a></li>
                <li><a href={adminHref('editor')}>{plural(posts.filter((item) => item.native).length, 'CMS-authored post', 'CMS-authored posts')}</a></li>
              </ul>
            )}
          </Box>
          <Box title="Activity" id="wpa-activity">
            <h3 className="wpa-subhead">Recently Published</h3>
            {recent.length === 0 ? <p className="wpa-muted">No posts yet.</p> : (
              <ul className="wpa-activity">
                {recent.map((item) => (
                  <li key={item.id}>
                    <span className="wpa-muted">{item.publishedAt ? formatDate(item.publishedAt) : ''}</span>
                    <a href={postHref(item.slug)}>{item.title || '(no title)'}</a>
                  </li>
                ))}
              </ul>
            )}
          </Box>
        </div>
        <div className="wpa-dashboard__col">
          <Box title="Catalog Status" id="wpa-catalog">
            {!dataset ? (
              <StateNotice state={props.loading ? 'loading' : 'partial'} title={props.loading ? 'Reading the published catalog...' : 'No published catalog is available yet'} message={props.loading ? 'Admin stays reachable while the QDN catalog loads.' : 'No qms-cms-manifest could be read for this site. Publish the site with the Migration Publisher first, then refresh.'} />
            ) : dataset.state === 'error' ? (
              <StateNotice state="error" title="Catalog unavailable" message={dataset.message || 'The published catalog could not be read.'} notices={dataset.notices} />
            ) : (
              <p>Catalog state: <strong>{dataset.state}</strong>{dataset.source ? ' · source: ' + dataset.source : ''}{dataset.generatedAt ? ' · generated ' + formatDate(dataset.generatedAt) : ''}{dataset.loadingMore ? ' · still loading' : ''}</p>
            )}
            <p><button type="button" className="wpa-button-secondary" onClick={props.onRefresh}>Refresh catalog</button></p>
          </Box>
          <Box title="Your Account" id="wpa-account">
            <p>{props.identity.message}</p>
            <table className="wpa-form-table wpa-form-table--compact">
              <tbody>
                <tr><th scope="row">Canonical site</th><td>{props.identity.siteName || props.identity.qdnName}</td></tr>
                <tr><th scope="row">Role</th><td>{props.identity.role}</td></tr>
                <tr><th scope="row">QDN name</th><td>{props.identity.qdnName || '(not configured)'}</td></tr>
                <tr><th scope="row">Account</th><td><code>{props.identity.address}</code></td></tr>
                <tr><th scope="row">Name record</th><td>{props.identity.nameRecordStatus}</td></tr>
              </tbody>
            </table>
          </Box>
        </div>
      </div>
    </>
  );
}
