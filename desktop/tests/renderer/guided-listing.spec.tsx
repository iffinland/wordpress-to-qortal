import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { GuidedStudio } from '../../src/renderer/components/GuidedStudio.js';
import { ProjectSettings } from '../../src/renderer/components/ProjectSettings.js';
import type { ProjectDocument } from '../../src/shared/types.js';
import { mockApi, project } from './fixtures.js';

function withWebsite(website?: Record<string, unknown>): ProjectDocument {
  const value = project();
  const { website: _website, desktopWizard: _wizard, ...settings } = value.settings as Record<string, unknown>;
  return { ...value, settings: { ...settings, ...(website ? { website } : {}) } } as ProjectDocument;
}

async function saveThroughGuide(start: ProjectDocument, fillIn: () => Promise<void>) {
  const client = mockApi(); window.qms = client; let current = start;
  client.projects.open = vi.fn(async () => ({ project: current, snapshot: {} }));
  client.projects.update = vi.fn(async (_id, patch) => { current = { ...current, ...patch, settings: { ...current.settings, ...(patch.settings as object ?? {}) } } as ProjectDocument; return { project: current }; });
  render(<GuidedStudio onAdvanced={vi.fn()} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Continue this website' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Connect and continue' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Continue' }));
  await screen.findByLabelText(/Your registered Qortal name/);
  await fillIn();
  await userEvent.click(screen.getByRole('button', { name: 'Check selected content' }));
  await waitFor(() => expect(client.workflow).toHaveBeenCalledWith(expect.anything(), 'preview', expect.anything()));
  return current.settings.website as Record<string, unknown>;
}

it('publishes a new project as WEBSITE with its category and tags', async () => {
  const website = await saveThroughGuide(withWebsite(), async () => {
    await userEvent.selectOptions(screen.getByLabelText(/Category/), 'NEWS');
    await userEvent.type(screen.getByLabelText(/Tags/), 'news, #community, news');
  });
  expect(website).toMatchObject({ cms: 'generic-cms', service: 'WEBSITE', category: 'NEWS', tags: ['news', 'community'] });
});

it('keeps the service and listing of a project that has website settings', async () => {
  const website = await saveThroughGuide(withWebsite({ cms: 'generic-cms', service: 'APP', category: 'HISTORY', tags: ['archive'] }), async () => {
    expect(screen.getByLabelText(/Category/)).toHaveValue('HISTORY');
    expect(screen.getByLabelText(/Tags/)).toHaveValue('archive');
  });
  expect(website).toMatchObject({ service: 'APP', category: 'HISTORY', tags: ['archive'] });
});

it('lets the user choose APP when the WEBSITE address is already in use', async () => {
  const website = await saveThroughGuide(withWebsite(), async () => {
    expect(screen.getByLabelText(/Publish as/)).toHaveValue('WEBSITE');
    await userEvent.selectOptions(screen.getByLabelText(/Publish as/), 'APP');
    expect(screen.getByText(/qortal:\/\/APP\//)).toBeInTheDocument();
  });
  expect(website).toMatchObject({ service: 'APP' });
});

it('explains a tag that Qortal would not keep before anything is prepared', async () => {
  window.qms = mockApi();
  render(<ProjectSettings project={withWebsite({ cms: 'generic-cms' })} nodeUrl="http://127.0.0.1:12391" onBack={vi.fn()} onSaved={vi.fn(async () => {})} />);
  expect(screen.getByLabelText(/Publish as/)).toHaveValue('APP');
  await userEvent.type(screen.getByLabelText(/Tags/), 'this tag is far too long');
  expect(screen.getByRole('alert')).toHaveTextContent(/up to 20 characters/);
  expect(screen.getByRole('button', { name: 'Save website settings' })).toBeDisabled();
});
