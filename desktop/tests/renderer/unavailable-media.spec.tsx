import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { GuidedStudio } from '../../src/renderer/components/GuidedStudio.js';
import { mockApi } from './fixtures.js';

it('lists files that stay links to the original website next to the ready package', async () => {
  const client = mockApi(); window.qms = client;
  client.workflow = vi.fn(async () => ({
    status: 'ready', stage: 'publish', cursor: 0, total: 5, batchItemCount: 5, batches: [],
    handoffId: 'hof_test',
    message: 'Your package is ready. 2 picture(s) or file(s) could not be downloaded from the website and stay links to the original.',
    bundle: { absolutePath: '/home/user/Documents/Qortal Migration Studio/Site/package.zip', filename: 'package.zip', bytes: 2048, sha256: 'sha256:x' },
    unavailableMedia: [{ url: 'https://media.example.org/study.pdf', code: 'MEDIA_ACCESS_DENIED', httpStatus: 403 },
      { url: 'https://cdn.example.org/show.mp3', code: 'MEDIA_RATE_LIMITED', httpStatus: 429 }]
  }));
  render(<GuidedStudio onAdvanced={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Continue this website' }));
  expect(await screen.findByText('Your publication package is ready')).toBeInTheDocument();
  expect(screen.getByText(/could not be downloaded from the website and stay links to the original/)).toBeInTheDocument();
  await userEvent.click(screen.getByText('2 picture(s) or file(s) stay links to the original website'));
  expect(screen.getByText('https://media.example.org/study.pdf')).toBeInTheDocument();
  expect(screen.getByText(/the website refused access \(HTTP 403\)/)).toBeInTheDocument();
  expect(screen.getByText(/the website kept limiting downloads \(HTTP 429\)/)).toBeInTheDocument();
});
