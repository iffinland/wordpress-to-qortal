import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Keeps a player in reach: while `active` and scrolled out of view it sits at
 * the bottom of the window. The player itself is never remounted, so the
 * sound goes on.
 */
export function FloatingPlayer(props: { active: boolean; className: string; children: ReactNode }) {
  const place = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(true);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const element = place.current;
    if (!element || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry.isIntersecting) setHeight(entry.boundingClientRect.height);
      setVisible(entry.isIntersecting);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const floating = props.active && !visible;
  return (
    <div ref={place} style={floating ? { minHeight: height } : undefined}>
      <div className={'listen ' + props.className + (floating ? ' listen--floating' : '')}>{props.children}</div>
    </div>
  );
}
