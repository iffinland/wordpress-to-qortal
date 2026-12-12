/**
 * The site menu. Some links are added by the CMS itself when the owner has not
 * placed them. The public header and Appearance → Menus both use this list, so
 * the owner can see and arrange every link that visitors see.
 */
const AUTOMATIC_LINKS = [
  { label: 'Gallery', href: '#/gallery', needs: 'hasGalleries' },
  { label: 'Videos', href: '#/videos', needs: 'hasVideos' },
  { label: 'Posts', href: '#/posts' },
  { label: 'Search', href: '#/search' }
];

export const MAX_MENU_ITEMS = 16;

const linked = (items, href) => items.some((item) => String(item.href || '').indexOf(href) === 0);

/** Automatic links the owner removed from the menu. */
export function hiddenMenuLinks(appearance) {
  const hidden = appearance && Array.isArray(appearance.hiddenMenuLinks) ? appearance.hiddenMenuLinks : [];
  return AUTOMATIC_LINKS.map((link) => link.href).filter((href) => hidden.includes(href));
}

/** The owner's links in their order, then the automatic links they have not placed or removed. */
export function completeMenu(items, appearance, content = {}) {
  const hidden = hiddenMenuLinks(appearance);
  return [
    ...items,
    ...AUTOMATIC_LINKS
      .filter((link) => (!link.needs || content[link.needs]) && !hidden.includes(link.href) && !linked(items, link.href))
      .map(({ label, href }) => ({ label, href }))
  ];
}

/** Keep an automatic link away after the owner removes it, until they add it again. */
export function hiddenAfterEdit(appearance, before, after) {
  const hidden = hiddenMenuLinks(appearance);
  return AUTOMATIC_LINKS.map((link) => link.href)
    .filter((href) => !linked(after, href) && (hidden.includes(href) || linked(before, href)));
}
