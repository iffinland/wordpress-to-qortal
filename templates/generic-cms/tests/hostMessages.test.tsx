import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { hostTheme, listenToHost, routeFromHostPath } from '../src/lib/hostMessages.js';
import { useUnsavedGuard } from '../src/hooks/useUnsavedGuard.js';

const onThemeChange = vi.fn();
const posted = vi.fn();
let stop = () => {};

function send(data: any, source: any = window) {
  window.dispatchEvent(new MessageEvent('message', { data: { requestedHandler: 'UI', ...data }, source }));
}

beforeEach(() => {
  vi.useFakeTimers();
  (window as any)._qdnTheme = 'light';
  window.history.replaceState(null, '', '/#/posts');
  vi.spyOn(window, 'postMessage').mockImplementation(posted as any);
  stop = listenToHost({ onThemeChange });
});
afterEach(() => {
  stop(); cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); onThemeChange.mockReset(); posted.mockReset();
  delete (window as any)._qdnTheme; delete (window as any)._qdnContext;
});

describe('Back button of Hub', () => {
  it('opens the page and answers with exactly the path received', () => {
    send({ action: 'NAVIGATE_TO_PATH', path: '/index.html#/search?q=a%20b' });
    expect(posted).toHaveBeenCalledWith({ action: 'NAVIGATION_SUCCESS', path: '/index.html#/search?q=a%20b' }, '*');
    expect(window.location.hash).toBe('#/search?q=a%20b');
  });

  it('finds the route of every address that Core reports', () => {
    expect(routeFromHostPath('/#/posts/one', '')).toBe('#/posts/one');
    expect(routeFromHostPath('/', '')).toBe('#/');
    expect(routeFromHostPath('/index.html', '#/posts/first')).toBe('#/posts/first');
    expect(routeFromHostPath('/index.html?go=posts%2Fone', '')).toBe('#/posts/one');
    expect(routeFromHostPath('index.html#/videos', '#/posts/first')).toBe('#/videos');
    expect(routeFromHostPath('', '#/posts/first')).toBe('#/');
    expect(routeFromHostPath('/#javascript:alert(1)', '')).toBe('#/');
  });

  it('reports a page change also when the page is already shown', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    send({ action: 'NAVIGATE_TO_PATH', path: '/#/posts' });
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('answers at once, but keeps unsaved work until the owner decides', () => {
    const guard = renderHook(() => useUnsavedGuard(true));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    send({ action: 'NAVIGATE_TO_PATH', path: '/#/' });
    expect(posted).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(window.location.hash).toBe('#/posts');
    confirm.mockReturnValue(true);
    send({ action: 'NAVIGATE_TO_PATH', path: '/#/' });
    vi.advanceTimersByTime(100);
    expect(window.location.hash).toBe('#/');
    guard.unmount();
    send({ action: 'NAVIGATE_TO_PATH', path: '/#/posts' });
    expect(window.location.hash).toBe('#/posts');
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it('ignores messages that are not from Hub', () => {
    send({ action: 'NAVIGATE_TO_PATH', path: '/#/', requestedHandler: undefined });
    send({ action: 'NAVIGATE_TO_PATH', path: '/#/' }, null);
    expect(window.location.hash).toBe('#/posts');
    expect(posted).not.toHaveBeenCalled();
  });
});

describe('theme of Hub', () => {
  it('tells the first report apart from a real change', () => {
    send({ action: 'THEME_CHANGED', theme: 'light' });
    send({ action: 'THEME_CHANGED', theme: 'dark' });
    send({ action: 'THEME_CHANGED', theme: 'blue' });
    expect(onThemeChange.mock.calls).toEqual([['light', false], ['dark', true]]);
  });

  it('is not used on a public gateway', () => {
    expect(hostTheme()).toBe('light');
    (window as any)._qdnContext = 'gateway';
    expect(hostTheme()).toBe('');
  });
});
