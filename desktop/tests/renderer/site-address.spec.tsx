import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { GuidedStudio } from '../../src/renderer/components/GuidedStudio.js';
import { SiteAddress, siteAddress } from '../../src/renderer/components/SiteAddress.js';
import { mockApi } from './fixtures.js';

const published = (deployment: unknown) => {
  const client = mockApi(); window.qms = client;
  client.workflow = vi.fn(async () => ({ status: 'published', stage: 'publish', cursor: 5, total: 5, batches: [], handoffId: 'hof_test', deployment }));
  return client;
};
const open = async () => {
  render(<GuidedStudio onAdvanced={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Continue this website' }));
  await screen.findByText('Your website is verified on Qortal');
};

it('builds the address that Qortal Hub opens', () => {
  expect(siteAddress({ service: 'WEBSITE', name: 'My Site', identifier: 'default' })).toBe('qortal://WEBSITE/My%20Site/');
  expect(siteAddress({ service: 'APP', name: 'My Site', identifier: 'blog 2' })).toBe('qortal://APP/My%20Site/?identifier=blog%202');
});

it('shows and copies the address instead of opening a browser', async () => {
  const user = userEvent.setup();
  const client = published({ service: 'APP', name: 'Demo Name', identifier: 'default' });
  await open();
  expect(screen.queryByRole('button', { name: 'Open website' })).toBeNull();
  expect(screen.getByLabelText(/address in Qortal/)).toHaveValue('qortal://APP/Demo%20Name/');
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  await user.click(screen.getByRole('button', { name: 'Copy website address' }));
  expect(writeText).toHaveBeenCalledWith('qortal://APP/Demo%20Name/');
  expect(await screen.findByText(/Address copied/)).toBeInTheDocument();
  expect(client.app.openUrl).not.toHaveBeenCalled();
});

it('selects the address when it cannot be copied', async () => {
  const user = userEvent.setup();
  render(<SiteAddress deployment={{ service: 'APP', name: 'Demo', identifier: 'default' }} />);
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
  await user.click(screen.getByRole('button', { name: 'Copy website address' }));
  expect(await screen.findByText(/could not be copied/)).toBeInTheDocument();
  expect(screen.getByRole('textbox')).toHaveFocus();
});

it('shows no address when only content was published', async () => {
  published(null);
  await open();
  expect(screen.queryByRole('button', { name: 'Copy website address' })).toBeNull();
});
