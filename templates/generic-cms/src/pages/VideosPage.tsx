import { useMemo, useState } from 'react';
import type { CmsContentItem, CmsTemplateConfig, SiteVideo } from '../types';
import { AttachmentView, type AttachmentMeta } from '../components/AttachmentView';
import { PlayIcon } from '../components/AttachmentIcons';
import { ContentHtml } from '../components/ContentHtml';
import { PostQuickActions } from '../components/PostQuickActions';
import { StateNotice } from '../components/StateNotice';
import { NotFoundPage } from './NotFoundPage';
import { descriptionHtml, filterVideos, playlistsOf } from '../lib/videos.js';
import { videoHref } from '../lib/routes.js';
import { refUrl } from '../lib/siteCatalog.js';
import { formatDate } from '../lib/text.js';
import { ShareLink } from '../components/ShareLink';
import { ChatLinkButton } from '../components/ChatLinkButton';

const PAGE_SIZE = 12;

function VideoTile(props: { video: SiteVideo }) {
  const { video } = props;
  const [failed, setFailed] = useState(false);
  return (
    <li className="video-tile">
      <a href={videoHref(video.slug)}>
        <span className="video-tile__media">
          {video.poster && !failed ? <img src={refUrl(video.poster)} alt="" loading="lazy" onError={() => setFailed(true)} /> : null}
          <PlayIcon />
        </span>
        <span className="video-tile__title">{video.title}</span>
      </a>
      <p className="video-tile__meta">{[video.date ? formatDate(video.date) : '', video.playlist].filter(Boolean).join(' · ')}</p>
      {video.description ? <p className="video-tile__text">{video.description}</p> : null}
      <div className="video-tile__actions">
        <ShareLink compact route={videoHref(video.slug)} target={'“' + video.title + '”'} />
        <ChatLinkButton compact video={video.video} title={video.title} />
      </div>
    </li>
  );
}

function VideoList(props: { videos: SiteVideo[] }) {
  const [query, setQuery] = useState('');
  const [playlist, setPlaylist] = useState('');
  const [sort, setSort] = useState('newest');
  const [shown, setShown] = useState(PAGE_SIZE);
  const playlists = useMemo(() => playlistsOf(props.videos), [props.videos]);
  const found = useMemo(() => filterVideos(props.videos, { query, playlist, sort }) as SiteVideo[], [props.videos, query, playlist, sort]);
  const change = (apply: () => void) => { apply(); setShown(PAGE_SIZE); };
  return (
    <div className="page videos-page">
      <h1>Videos</h1>
      <div className="videos-page__tools" role="search">
        <label>Search<input type="search" value={query} onChange={(event) => change(() => setQuery(event.target.value))} /></label>
        <label>Sort<select value={sort} onChange={(event) => change(() => setSort(event.target.value))}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
        {playlists.length ? (
          <label>Playlist<select value={playlist} onChange={(event) => change(() => setPlaylist(event.target.value))}>
            <option value="">All videos</option>
            {playlists.map((name) => <option key={name} value={name}>{name}</option>)}
          </select></label>
        ) : null}
      </div>
      <p className="visually-hidden" role="status">{found.length} video(s)</p>
      {found.length ? <ul className="video-grid">{found.slice(0, shown).map((video) => <VideoTile key={video.id} video={video} />)}</ul>
        : <StateNotice state="empty" title={props.videos.length ? 'No videos match' : 'No videos yet'} message={props.videos.length ? 'Try other words or another playlist.' : 'Videos appear here after they are published.'} />}
      {found.length > shown ? <button type="button" className="button button--ghost" onClick={() => setShown(shown + PAGE_SIZE)}>Show more videos</button> : null}
    </div>
  );
}

function VideoDetail(props: { video: SiteVideo; videos: SiteVideo[]; config: CmsTemplateConfig }) {
  const { video } = props;
  const media = video.video;
  // The player loads a poster under the video's own name; a poster of another name is passed as an address.
  const meta = { kind: 'video', service: 'VIDEO', name: media.name, identifier: media.identifier, filename: media.filename, title: video.title, mime: media.mime, size: media.size, poster: '', preview: null } as AttachmentMeta;
  const related = (filterVideos(props.videos.filter((entry) => entry.id !== video.id), { playlist: video.playlist }) as SiteVideo[]).slice(0, 3);
  return (
    <article className="page page--article videos-page--detail">
      <p className="eyebrow"><a href={videoHref()}>Videos</a></p>
      <h1>{video.title}</h1>
      <p className="article-meta">{video.date ? <time dateTime={video.date}>{formatDate(video.date)}</time> : null}{video.playlist ? <span>{video.playlist}</span> : null}</p>
      <AttachmentView meta={meta} localPosterUrl={refUrl(video.poster) || undefined} />
      <PostQuickActions config={props.config} item={{ id: 'video:' + video.id, slug: video.slug, section: 'videos' } as unknown as CmsContentItem} noun="video">
        {video.description ? <ContentHtml html={descriptionHtml(video.description)} /> : null}
      </PostQuickActions>
      {related.length ? (
        <section aria-labelledby="more-videos">
          <h2 id="more-videos">{video.playlist ? 'More from ' + video.playlist : 'More videos'}</h2>
          <ul className="video-grid">{related.map((entry) => <VideoTile key={entry.id} video={entry} />)}</ul>
        </section>
      ) : null}
    </article>
  );
}

export function VideosPage(props: { videos: SiteVideo[]; loading: boolean; slug?: string; config: CmsTemplateConfig }) {
  if (props.loading && props.videos.length === 0) return <div className="page" aria-busy="true"><StateNotice state="loading" title="Loading videos..." /></div>;
  if (!props.slug) return <VideoList videos={props.videos} />;
  const video = props.videos.find((entry) => entry.slug === props.slug);
  if (!video) return <NotFoundPage title="Video not found" message="No published video has this address." />;
  return <VideoDetail key={video.id} video={video} videos={props.videos} config={props.config} />;
}
