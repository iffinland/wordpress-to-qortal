import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, TouchEvent as ReactTouchEvent } from 'react';
import type { Gallery, GalleryImage } from '../types';
import { createQdnResourceUrl } from '../lib/qortal.js';
import { StateNotice } from '../components/StateNotice';
import { ShareLink } from '../components/ShareLink';

const galleryHref = (slug: string) => '#/gallery/' + encodeURIComponent(slug);

function imageUrl(image: GalleryImage) {
  return createQdnResourceUrl(image.service, image.name, image.identifier);
}

function imageLabel(image: GalleryImage, fallback: string) {
  return image.caption || image.alt || fallback;
}

/** Swipe left/right on touch screens; returns handlers for the swipe area. */
function useSwipe(count: number, onStep: (step: 1 | -1) => void) {
  const start = useRef<number | null>(null);
  return {
    onTouchStart: (event: ReactTouchEvent) => { start.current = event.touches[0]?.clientX ?? null; },
    onTouchEnd: (event: ReactTouchEvent) => {
      if (start.current == null) return;
      const delta = (event.changedTouches[0]?.clientX ?? 0) - start.current;
      start.current = null;
      if (Math.abs(delta) < 50 || count < 2) return;
      onStep(delta > 0 ? -1 : 1);
    }
  };
}

function GalleryImageView(props: { image: GalleryImage; title: string; failed: boolean; onError: () => void; eager?: boolean }) {
  if (props.failed) {
    return <StateNotice state="error" title="Image unavailable" message="This QDN image could not be loaded. It may still be publishing." />;
  }
  return (
    <img
      src={imageUrl(props.image)}
      alt={props.image.alt || props.image.caption || props.title}
      loading={props.eager ? 'eager' : 'lazy'}
      onError={props.onError}
    />
  );
}

/**
 * Full-screen viewer: a fixed overlay over the whole page, and the browser's
 * own full-screen mode where the host allows it.
 */
function Lightbox(props: {
  images: GalleryImage[];
  index: number;
  title: string;
  failed: Record<number, boolean>;
  onFailed: (index: number) => void;
  onClose: () => void;
  onIndex: (next: number) => void;
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const count = props.images.length;
  const image = props.images[props.index];
  const step = (direction: 1 | -1) => props.onIndex((props.index + direction + count) % count);
  const swipe = useSwipe(count, step);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const element = dialogRef.current as (HTMLDivElement & { requestFullscreen?: () => Promise<void> }) | null;
    // Qortal Hub may not allow browser full screen; the overlay still covers the page.
    try { void element?.requestFullscreen?.()?.catch?.(() => undefined); } catch { /* overlay only */ }
    return () => {
      try { if (document.fullscreenElement) void document.exitFullscreen?.()?.catch?.(() => undefined); } catch { /* ignore */ }
      if (previous) previous.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); props.onClose(); }
      if (event.key === 'ArrowLeft' && count > 1) { event.preventDefault(); step(-1); }
      if (event.key === 'ArrowRight' && count > 1) { event.preventDefault(); step(1); }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter((element) => !element.hasAttribute('disabled'));
        if (focusable.length > 0) {
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props.index, count]);

  if (!image) return null;
  return (
    <div
      ref={dialogRef}
      className="qms-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={props.title + ' image ' + (props.index + 1) + ' of ' + count}
      {...swipe}
    >
      <div className="qms-lightbox__bar">
        <p className="qms-lightbox__count">{props.index + 1} / {count}</p>
        <button ref={closeRef} type="button" className="qms-lightbox__close" onClick={props.onClose} aria-label="Close full screen">Close ✕</button>
      </div>
      <div className="qms-lightbox__stage">
        {count > 1 ? <button type="button" className="qms-gallery-nav qms-gallery-nav--prev" onClick={() => step(-1)} aria-label="Previous image">‹</button> : null}
        <figure className="qms-lightbox__figure">
          <GalleryImageView image={image} title={props.title} failed={Boolean(props.failed[props.index])} onError={() => props.onFailed(props.index)} eager />
          {image.caption ? <figcaption>{image.caption}</figcaption> : null}
        </figure>
        {count > 1 ? <button type="button" className="qms-gallery-nav qms-gallery-nav--next" onClick={() => step(1)} aria-label="Next image">›</button> : null}
      </div>
    </div>
  );
}

/**
 * The gallery slider: a large image with previous/next buttons, a full-screen
 * button and a strip of thumbnails to jump to any image.
 */
function GallerySlider(props: { gallery: Gallery }) {
  const { gallery } = props;
  const images = gallery.images;
  const count = images.length;
  const [index, setIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const thumbsRef = useRef<HTMLUListElement | null>(null);
  const step = (direction: 1 | -1) => setIndex((current) => (current + direction + count) % count);
  const swipe = useSwipe(count, step);
  const markFailed = (failedIndex: number) => setFailed((current) => ({ ...current, [failedIndex]: true }));

  useEffect(() => {
    document.body.classList.toggle('lightbox-open', fullscreen);
    return () => document.body.classList.remove('lightbox-open');
  }, [fullscreen]);

  useEffect(() => {
    const active = thumbsRef.current?.querySelector<HTMLElement>('[aria-current="true"]');
    active?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [index]);

  if (count === 0) {
    return <StateNotice state="empty" title="No images yet" message="This gallery has no images yet." />;
  }
  const image = images[index] ?? images[0];
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (fullscreen || count < 2) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
  };

  return (
    <section className="qms-gallery-viewer" aria-label={gallery.title + ' gallery'} onKeyDown={onKeyDown}>
      <div className="qms-gallery-stage" {...swipe}>
        <figure className="qms-gallery-stage__figure">
          <GalleryImageView image={image} title={gallery.title} failed={Boolean(failed[index])} onError={() => markFailed(index)} eager />
        </figure>
        {count > 1 ? <button type="button" className="qms-gallery-nav qms-gallery-nav--prev" onClick={() => step(-1)} aria-label="Previous image">‹</button> : null}
        {count > 1 ? <button type="button" className="qms-gallery-nav qms-gallery-nav--next" onClick={() => step(1)} aria-label="Next image">›</button> : null}
        <button type="button" className="qms-gallery-fullscreen" onClick={() => setFullscreen(true)} aria-label={imageLabel(image, gallery.title) + ', open full screen'}>
          <span aria-hidden="true">⛶</span> Full screen
        </button>
      </div>
      <div className="qms-gallery-meta">
        <span className="qms-gallery-meta__count">{index + 1} / {count}</span>
        {image.caption ? <span className="qms-gallery-meta__caption">{image.caption}</span> : null}
      </div>
      {count > 1 ? (
        <ul className="qms-gallery-thumbs" ref={thumbsRef} aria-label="Gallery images">
          {images.map((thumb, thumbIndex) => (
            <li key={thumb.identifier + ':' + thumbIndex}>
              <button
                type="button"
                className="qms-gallery-thumb"
                aria-current={thumbIndex === index ? 'true' : undefined}
                aria-label={'Show image ' + (thumbIndex + 1) + ': ' + imageLabel(thumb, gallery.title)}
                onClick={() => setIndex(thumbIndex)}
              >
                <img src={imageUrl(thumb)} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {fullscreen ? (
        <Lightbox
          images={images}
          index={index}
          title={gallery.title}
          failed={failed}
          onFailed={markFailed}
          onClose={() => setFullscreen(false)}
          onIndex={setIndex}
        />
      ) : null}
    </section>
  );
}

export function GalleryPage(props: { galleries: Gallery[]; catalogLoading?: boolean; catalogError?: string; slug?: string }) {
  const galleries = useMemo(() => props.galleries || [], [props.galleries]);
  if (props.catalogLoading) {
    return <div className="page"><StateNotice state="loading" title="Loading galleries..." /></div>;
  }
  if (props.catalogError) {
    return <div className="page"><StateNotice state="error" title="Galleries unavailable" message={props.catalogError} /></div>;
  }
  if (props.slug) {
    const gallery = galleries.find((item) => item.slug === props.slug);
    if (!gallery) return <div className="page"><h1>Gallery not found</h1><p><a href="#/gallery">All galleries</a></p></div>;
    return (
      <div className="page qms-gallery-page">
        <p className="qms-gallery-back"><a href="#/gallery">← All galleries</a></p>
        <h1>{gallery.title}</h1>
        {gallery.description ? <p className="muted">{gallery.description}</p> : null}
        <ShareLink route={galleryHref(gallery.slug)} target="this gallery" />
        <GallerySlider key={gallery.id} gallery={gallery} />
      </div>
    );
  }
  if (galleries.length === 0) {
    return <div className="page"><h1>Galleries</h1><StateNotice state="empty" title="No galleries yet" message="Galleries published by the site owner will appear here." /></div>;
  }
  return (
    <div className="page qms-gallery-page">
      <h1>Galleries</h1>
      <ul className="qms-gallery-list">
        {galleries.map((gallery) => {
          const cover = gallery.images[0];
          return (
            <li key={gallery.id} className="qms-gallery-list__item">
              <a className="qms-gallery-list__link" href={galleryHref(gallery.slug)}>
                <span className="qms-gallery-list__thumb">
                  {cover ? <img src={imageUrl(cover)} alt="" loading="lazy" /> : <span className="qms-gallery-list__empty" aria-hidden="true">▦</span>}
                </span>
                <span className="qms-gallery-list__title">{gallery.title}</span>
                <span className="qms-gallery-list__count muted">{gallery.images.length} {gallery.images.length === 1 ? 'image' : 'images'}</span>
              </a>
              <ShareLink compact route={galleryHref(gallery.slug)} target={'“' + gallery.title + '”'} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
