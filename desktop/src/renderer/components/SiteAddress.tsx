import React, { useRef, useState } from 'react';

type Deployment = { service: string; name: string; identifier?: string | null };

/** The address that Qortal Hub opens. Hub reads another identifier only from the query. */
export function siteAddress({ service, name, identifier }: Deployment): string {
  const base = 'qortal://' + (service === 'WEBSITE' ? 'WEBSITE' : 'APP') + '/' + encodeURIComponent(name) + '/';
  return identifier && identifier !== 'default' ? base + '?identifier=' + encodeURIComponent(identifier) : base;
}

/**
 * Shows where the published website is. Hub does not accept links from other
 * programs, so there is no button that opens it: the user pastes the address.
 */
export function SiteAddress({ deployment }: { deployment: Deployment }) {
  const address = siteAddress(deployment);
  const field = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setNotice('Address copied. Paste it into the address bar of Qortal Hub.');
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice('The address could not be copied. It is selected; copy it with Ctrl+C (Mac: Cmd+C).');
    }
  }
  return <div className="stack-sm">
    <label className="field">
      <span className="field-label">Your website's address in Qortal</span>
      <input ref={field} readOnly value={address} onFocus={(event) => event.currentTarget.select()} />
      <span className="hint">To see your website, open Qortal Hub and paste this address into its address bar.</span>
    </label>
    <div className="row wrap gap"><button type="button" onClick={() => void copy()}>Copy website address</button><span className="small" role="status">{notice}</span></div>
  </div>;
}
