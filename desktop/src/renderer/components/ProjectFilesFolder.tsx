import React, { useState } from 'react';
import { api } from '../api.js';
import type { DesktopSettings } from '../../shared/types.js';
import { Alert, ErrorText } from './Common.js';

/**
 * The visible folder where QMS saves the files a user needs: the publication
 * package for Migration Publisher and support files, one folder per website.
 * Internal project data stays in the application workspace.
 */
export function ProjectFilesFolder({ settings, disabled = false, firstRun = false, onChanged }: {
  settings: DesktopSettings;
  disabled?: boolean;
  firstRun?: boolean;
  onChanged: (settings: DesktopSettings) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function run(action: () => Promise<DesktopSettings | { cancelled: true } | Record<string, unknown>>) {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (result && typeof result === 'object' && 'filesRoot' in result) onChanged(result as DesktopSettings);
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  const choose = <button type="button" disabled={disabled || busy} onClick={() => void run(() => api().filesRoot.choose())}>{firstRun ? 'Choose another folder…' : 'Change folder…'}</button>;

  if (firstRun) {
    return <Alert tone="info" title="Where should your project files be saved?">
      <p>QMS saves the files you need here: the publication package you open in Migration Publisher, and support files. Each website gets its own folder.</p>
      <p><code className="wrap-anywhere" data-testid="files-root">{settings.filesRoot}</code></p>
      <div className="row wrap gap">
        <button type="button" className="primary" disabled={disabled || busy} onClick={() => void run(() => api().filesRoot.confirm())}>Use this folder</button>
        {choose}
      </div>
      <p className="small muted">You can change this later in Settings &amp; help.</p>
      <ErrorText error={error} />
    </Alert>;
  }

  return <div className="stack-sm" data-testid="files-root-setting">
    <strong>Project files folder</strong>
    <code className="wrap-anywhere" data-testid="files-root">{settings.filesRoot}</code>
    <p className="small muted">Publication packages and support files are saved here, one folder per website. Packages you made earlier stay where they were saved.</p>
    <div className="row wrap gap">
      <button type="button" disabled={busy} onClick={() => void run(() => api().filesRoot.open())}>Open folder</button>
      {choose}
    </div>
    <ErrorText error={error} />
  </div>;
}
