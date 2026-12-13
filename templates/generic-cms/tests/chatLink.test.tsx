import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AttachmentView } from '../src/components/AttachmentView';
import { VideosPage } from '../src/pages/VideosPage';
import { cmsConfig } from '../src/config/cmsConfig';
import { videoChatLink } from '../src/lib/chatEmbed.js';

const clipboard = (writeText: any) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
const meta = { kind: 'video', service: 'VIDEO', name: 'My Site', identifier: 'clip-1', filename: 'clip.mp4', title: 'Clip', mime: 'video/mp4', size: 10, poster: '', preview: null } as any;
const expected = 'qortal://use-embed/VIDEO?name=My%20Site&identifier=clip-1&service=VIDEO&mimeType=video%2Fmp4&fileName=clip.mp4';

/** What Hub does with a chat message: find the link, then split it. */
function readAsHub(message: string) {
  const link = message.match(/qortal:\/\/use-embed\/[^\s<>]+/)![0];
  const [type, query] = link.slice('qortal://use-embed/'.length).split('?');
  return { type, ...Object.fromEntries(query.split('&').map((pair) => pair.split('=')).map(([key, value]) => [key, decodeURIComponent(value)])) };
}

afterEach(cleanup);

describe('a video link for chat', () => {
  it('has the form that Qortal Hub plays', () => {
    expect(videoChatLink({ service: 'VIDEO', name: 'iffi vaba mees', identifier: 'qvb-1', mime: 'video/mp4' }))
      .toBe('qortal://use-embed/VIDEO?name=iffi%20vaba%20mees&identifier=qvb-1&service=VIDEO&mimeType=video%2Fmp4&fileName=qvb-1.mp4');
  });

  it('keeps special characters in names intact', () => {
    const video = { service: 'VIDEO', name: "A & B <x> (o'k)=1?", identifier: 'a#b', mime: 'video/webm', filename: 'öö & 50%.webm' };
    expect(readAsHub('<p>' + videoChatLink(video) + '</p>')).toEqual({ type: 'VIDEO', name: video.name, identifier: 'a#b', service: 'VIDEO', mimeType: 'video/webm', fileName: video.filename });
  });

  it('is empty without a full QDN address', () => {
    expect(videoChatLink({ service: 'VIDEO', name: 'x', identifier: '' })).toBe('');
    expect(videoChatLink(null)).toBe('');
  });
});

describe('the Copy for chat button', () => {
  it('copies the link of a video in a post', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    clipboard(writeText);
    render(<AttachmentView meta={meta} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy for chat: Clip' }));
    expect(await screen.findByText('Copied. Paste in chat')).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(expected);
  });

  it('shows the link when the device refuses to copy', async () => {
    clipboard(vi.fn().mockRejectedValue(new Error('denied')));
    render(<AttachmentView meta={meta} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy for chat: Clip' }));
    expect((await screen.findByLabelText('Copy this link and paste it in chat') as HTMLInputElement).value).toBe(expected);
  });

  it('is absent for a file that is not published yet and for other files', () => {
    render(<><AttachmentView meta={meta} localUrl="blob:x" /><AttachmentView meta={{ ...meta, kind: 'audio', service: 'AUDIO' }} /></>);
    expect(screen.queryByRole('button', { name: /Copy for chat/ })).toBeNull();
  });

  it('is on the cards of the Videos page and on the page of one video', () => {
    const video = { id: 'v1', title: 'Clip', slug: 'clip', description: '', playlist: '', date: '2026-01-01', video: { ...meta, sha256: '' }, poster: null } as any;
    const view = render(<VideosPage videos={[video]} loading={false} config={cmsConfig as any} />);
    expect(screen.getAllByRole('button', { name: 'Copy for chat: Clip' })).toHaveLength(1);
    view.rerender(<VideosPage videos={[video]} loading={false} slug="clip" config={cmsConfig as any} />);
    expect(screen.getAllByRole('button', { name: 'Copy for chat: Clip' })).toHaveLength(1);
  });
});
