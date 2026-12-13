import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { GuidedStudio } from '../../src/renderer/components/GuidedStudio.js';
import { mockApi } from './fixtures.js';

const review = (overrides = {}) => ({ token: 'token-1', needsConfirmation: false, approved: false, conflicts: [], target: { name: 'Telegram.EE', service: 'APP', cms: 'none' }, remote: { status: 'content-only', message: 'Only content is published. The website application at this address is not changed.' }, ...overrides });

async function open(destination: () => unknown) {
  const client = mockApi(); window.qms = client;
  client.workflow = vi.fn(async (_project: string, action: string) => action === 'destination' ? destination() : action === 'approveDestination' ? { approved: true } : { status: 'review', cursor: 0, total: 3, batchItemCount: 0, batches: [], message: 'Review your selection.' }) as unknown as typeof client.workflow;
  render(<GuidedStudio onAdvanced={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Continue this website' }));
  return { client, prepare: await screen.findByRole('button', { name: 'Prepare for Qortal' }) };
}
const REPLACE = /I understand that this package can replace the website/;

it('checks the address by itself and asks nothing when no website is replaced', async () => {
  // The answer is held back, so a slow test computer cannot skip the waiting state.
  let answer!: (value: unknown) => void;
  const { prepare } = await open(() => new Promise((resolve) => { answer = resolve; }));
  await waitFor(() => expect(answer).toBeTypeOf('function'));
  expect(prepare).toBeDisabled();
  answer(review());
  await waitFor(() => expect(prepare).toBeEnabled());
  expect(screen.getByText(/Only content is published/)).toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: REPLACE })).toBeNull();
});

it('asks once before another website is replaced', async () => {
  const { client, prepare } = await open(() => review({ needsConfirmation: true, remote: { status: 'different-site', message: 'Another website, "Old blog", is already published here. This package replaces it.' } }));
  const box = await screen.findByRole('checkbox', { name: REPLACE });
  expect(prepare).toBeDisabled();
  await userEvent.click(box);
  await waitFor(() => expect(prepare).toBeEnabled());
  expect(client.workflow).toHaveBeenCalledWith(expect.anything(), 'approveDestination', { token: 'token-1' });
});

it('remembers an earlier confirmation', async () => {
  const { prepare } = await open(() => review({ needsConfirmation: true, approved: true, remote: { status: 'other-app', message: 'An application is already published here.' } }));
  await waitFor(() => expect(prepare).toBeEnabled());
  expect(screen.getByRole('checkbox', { name: REPLACE })).toBeChecked();
});

it('offers another check when the node did not answer', async () => {
  let calls = 0;
  const { prepare } = await open(() => (calls += 1) === 1 ? review({ needsConfirmation: true, remote: { status: 'unknown', message: 'QMS could not check what is published at this address now.' } }) : review({ remote: { status: 'empty', message: 'Nothing is published here yet.' } }));
  await userEvent.click(await screen.findByRole('button', { name: 'Check again' }));
  await waitFor(() => expect(prepare).toBeEnabled());
});
