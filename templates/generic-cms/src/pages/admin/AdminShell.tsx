import { useEffect, useState, type ReactNode } from 'react';
import type { AdminSection, ViewerIdentity } from '../../types';
import { adminHref } from '../../lib/routes.js';
import { PublicationActivity } from '../../components/PublicationActivity';
import '../../styles/wp-admin.css';

type MenuChild = { section: AdminSection; label: string; also?: AdminSection[] };
type MenuItem = { id: string; label: string; icon: ReactNode; section: AdminSection; children?: MenuChild[]; also?: AdminSection[] };

// Simple line icons drawn for this CMS (20 x 20, currentColor).
const icon = (path: ReactNode) => <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{path}</svg>;
const ICONS = {
  dashboard: icon(<><path d="M3 13a7 7 0 0 1 14 0" /><path d="M10 13l3.5-4" /><circle cx="10" cy="13" r="1" /></>),
  posts: icon(<><path d="M4 3h9l3 3v11H4z" /><path d="M7 8h6M7 11h6M7 14h4" /></>),
  media: icon(<><rect x="3" y="4" width="14" height="12" rx="1" /><circle cx="7.5" cy="8.5" r="1.5" /><path d="M3 14l4-4 3 3 2-2 5 5" /></>),
  pages: icon(<><path d="M5 2h7l3 3v13H5z" /><path d="M12 2v3h3" /></>),
  appearance: icon(<><path d="M4 16c0-2 1-3 3-3 1.5 0 2 1 2 2s-.5 2-2.5 2H4z" /><path d="M9 13l7-8-1.5-1.5-7 8" /></>),
  users: icon(<><circle cx="10" cy="7" r="3" /><path d="M4 17c0-3 2.7-5 6-5s6 2 6 5" /></>),
  settings: icon(<><circle cx="10" cy="10" r="2.5" /><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" /></>),
  collapse: icon(<><circle cx="10" cy="10" r="7" /><path d="M11.5 7L8.5 10l3 3" /></>),
  home: icon(<><path d="M3 9.5L10 3l7 6.5" /><path d="M5 8v9h10V8" /></>),
  plus: icon(<><path d="M10 4v12M4 10h12" /></>),
  menu: icon(<><path d="M3 5h14M3 10h14M3 15h14" /></>)
};

export function adminMenu(identity: ViewerIdentity): MenuItem[] {
  const items: MenuItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: ICONS.dashboard, section: 'overview' },
    { id: 'posts', label: 'Posts', icon: ICONS.posts, section: 'editor', children: [
      { section: 'editor', label: 'All Posts' },
      { section: 'post-new', label: 'Add New Post' },
      { section: 'categories', label: 'Categories', also: ['taxonomy'] },
      { section: 'tags', label: 'Tags' }
    ] },
    { id: 'media', label: 'Media', icon: ICONS.media, section: 'media', children: [
      { section: 'media', label: 'Library' },
      { section: 'galleries', label: 'Galleries' },
      { section: 'videos', label: 'Videos' },
      { section: 'downloads', label: 'Downloads' }
    ] },
    { id: 'pages', label: 'Pages', icon: ICONS.pages, section: 'pages', children: [
      { section: 'pages', label: 'All Pages' },
      { section: 'page-new', label: 'Add New Page' }
    ] },
    { id: 'appearance', label: 'Appearance', icon: ICONS.appearance, section: 'menus', children: [
      { section: 'menus', label: 'Menus' }
    ] },
    identity.owner
      ? { id: 'users', label: 'Users', icon: ICONS.users, section: 'authors', children: [{ section: 'authors', label: 'Coauthors' }] }
      : { id: 'users', label: 'Users', icon: ICONS.users, section: 'imports', children: [{ section: 'imports', label: 'Publisher imports' }] },
    { id: 'settings', label: 'Settings', icon: ICONS.settings, section: 'settings', children: [{ section: 'settings', label: 'General' }] }
  ];
  return items;
}

const matches = (section: AdminSection, entry: { section: AdminSection; also?: AdminSection[] }) => entry.section === section || Boolean(entry.also?.includes(section));
export function activeMenuItem(items: MenuItem[], section: AdminSection) {
  return items.find((item) => matches(section, item) || item.children?.some((child) => matches(section, child))) || items[0];
}

const FOLD_KEY = 'qms-cms-admin-folded@1';

/**
 * Full-screen editorial administration: a top toolbar, a left menu with
 * submenus and a content area, in the familiar layout of classic web CMS
 * dashboards. It owns no data; every screen is rendered as `children`.
 */
export function AdminShell(props: {
  identity: ViewerIdentity;
  section: AdminSection;
  siteTitle: string;
  notices?: ReactNode;
  children: ReactNode;
  /** Extra toolbar actions, such as an update check. */
  toolbarExtra?: ReactNode;
}) {
  const items = adminMenu(props.identity);
  const active = activeMenuItem(items, props.section);
  const [folded, setFolded] = useState(() => typeof localStorage !== 'undefined' && localStorage.getItem(FOLD_KEY) === '1');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  useEffect(() => { setMobileOpen(false); setNewOpen(false); }, [props.section]);
  useEffect(() => {
    document.documentElement.classList.add('wpa-html');
    return () => document.documentElement.classList.remove('wpa-html');
  }, []);
  const toggleFold = () => {
    const next = !folded;
    setFolded(next);
    try { localStorage.setItem(FOLD_KEY, next ? '1' : '0'); } catch { /* preference only */ }
  };
  const who = props.identity.name || props.identity.qdnName || props.identity.address;

  return (
    <div className={'wpa' + (folded ? ' wpa--folded' : '') + (mobileOpen ? ' wpa--menu-open' : '')}>
      <a className="wpa-skip" href="#wpa-main" onClick={(event) => { event.preventDefault(); document.getElementById('wpa-main')?.focus(); }}>Skip to main content</a>
      <header className="wpa-bar" role="banner">
        <button type="button" className="wpa-bar__item wpa-bar__menu-toggle" aria-expanded={mobileOpen} aria-controls="wpa-menu" onClick={() => setMobileOpen(!mobileOpen)}>
          {ICONS.menu}<span className="visually-hidden">Menu</span>
        </button>
        <a className="wpa-bar__item wpa-bar__site" href="#/">{ICONS.home}<span className="wpa-bar__label">{props.siteTitle || 'Visit site'}</span></a>
        <div className="wpa-bar__new">
          <button type="button" className="wpa-bar__item" aria-expanded={newOpen} aria-haspopup="true" onClick={() => setNewOpen(!newOpen)}>
            {ICONS.plus}<span className="wpa-bar__label">New</span>
          </button>
          {newOpen ? (
            <ul className="wpa-bar__dropdown">
              <li><a href={adminHref('post-new')}>Post</a></li>
              <li><a href={adminHref('page-new')}>Page</a></li>
              <li><a href={adminHref('media')}>Media</a></li>
              <li><a href={adminHref('videos')}>Video</a></li>
              <li><a href={adminHref('downloads')}>Download</a></li>
            </ul>
          ) : null}
        </div>
        <span className="wpa-bar__spacer" />
        {props.toolbarExtra}
        <a className="wpa-bar__item" href="#/">View site</a>
        <span className="wpa-bar__item wpa-bar__account">Howdy, <strong>{who}</strong> <span className="wpa-bar__role">({props.identity.owner ? 'owner' : 'coauthor'})</span></span>
      </header>

      <nav id="wpa-menu" className="wpa-menu" aria-label="Administration">
        <ul className="wpa-menu__list">
          {items.map((item) => {
            const current = item === active;
            return (
              <li key={item.id} className={'wpa-menu__item' + (current ? ' wpa-menu__item--current' : '')}>
                <a className="wpa-menu__top" href={adminHref(item.section)} aria-current={current && !item.children ? 'page' : undefined}>
                  <span className="wpa-menu__icon">{item.icon}</span>
                  <span className="wpa-menu__label">{item.label}</span>
                </a>
                {item.children ? (
                  <ul className="wpa-menu__sub" aria-label={item.label}>
                    <li className="wpa-menu__sub-head" aria-hidden="true">{item.label}</li>
                    {item.children.map((child) => (
                      <li key={child.section}>
                        <a href={adminHref(child.section)} aria-current={matches(props.section, child) ? 'page' : undefined}>{child.label}</a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
          <li className="wpa-menu__collapse">
            <button type="button" onClick={toggleFold} aria-expanded={!folded}>
              <span className="wpa-menu__icon">{ICONS.collapse}</span>
              <span className="wpa-menu__label">Collapse menu</span>
            </button>
          </li>
        </ul>
      </nav>

      <main id="wpa-main" className="wpa-content" tabIndex={-1}>
        <div className="wpa-wrap">
          {/* Catalog and connection diagnostics belong to the Dashboard and Settings, not every screen. */}
          {props.section === 'overview' || props.section === 'settings' ? props.notices : null}
          <PublicationActivity />
          {props.children}
        </div>
      </main>
    </div>
  );
}

/** Screen title with an optional "Add New" style action, as list screens use. */
export function ScreenTitle(props: { title: string; action?: { label: string; href?: string; onClick?: () => void }; id?: string }) {
  return (
    <div className="wpa-heading">
      <h1 id={props.id} className="wpa-heading__title">{props.title}</h1>
      {props.action ? (
        props.action.href
          ? <a className="wpa-button-secondary" href={props.action.href}>{props.action.label}</a>
          : <button type="button" className="wpa-button-secondary" onClick={props.action.onClick}>{props.action.label}</button>
      ) : null}
      <hr className="wpa-heading__end" />
    </div>
  );
}
