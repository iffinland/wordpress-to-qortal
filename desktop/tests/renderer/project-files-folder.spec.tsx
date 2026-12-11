import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { GuidedStudio } from '../../src/renderer/components/GuidedStudio.js';
import { mockApi, settings } from './fixtures.js';

it('asks once where to save project files and remembers the answer', async () => {
  const client = mockApi();
  client.app.settings = vi.fn(async () => settings({ filesRootConfirmed: false }));
  client.filesRoot.confirm = vi.fn(async () => settings({ filesRootConfirmed: true }));
  window.qms = client;
  render(<GuidedStudio onAdvanced={vi.fn()} />);
  expect(await screen.findByText('Where should your project files be saved?')).toBeInTheDocument();
  expect(screen.getByTestId('files-root')).toHaveTextContent('/home/user/Documents/Qortal Migration Studio');
  await userEvent.click(screen.getByRole('button', { name: 'Use this folder' }));
  expect(client.filesRoot.confirm).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByText('Where should your project files be saved?')).not.toBeInTheDocument());
});

it('lets the user choose another folder from the first prompt and from settings', async () => {
  const client = mockApi();
  client.app.settings = vi.fn(async () => settings({ filesRootConfirmed: false }));
  client.filesRoot.choose = vi.fn(async () => settings({ filesRoot: '/home/user/Desktop/My sites', filesRootConfirmed: true }));
  window.qms = client;
  render(<GuidedStudio onAdvanced={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Choose another folder…' }));
  await waitFor(() => expect(screen.queryByText('Where should your project files be saved?')).not.toBeInTheDocument());

  await userEvent.click(screen.getByRole('button', { name: 'Settings & help' }));
  expect(screen.getByTestId('files-root')).toHaveTextContent('/home/user/Desktop/My sites');
  await userEvent.click(screen.getByRole('button', { name: 'Open folder' }));
  expect(client.filesRoot.open).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole('button', { name: 'Change folder…' }));
  expect(client.filesRoot.choose).toHaveBeenCalledTimes(2);
});

it('does not ask again once the folder is confirmed', async () => {
  window.qms = mockApi();
  render(<GuidedStudio onAdvanced={vi.fn()} />);
  await screen.findByRole('button', { name: 'Settings & help' });
  await waitFor(() => expect(window.qms.app.settings).toHaveBeenCalled());
  expect(screen.queryByText('Where should your project files be saved?')).not.toBeInTheDocument();
});
