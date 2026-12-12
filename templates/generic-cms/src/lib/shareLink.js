import { discoverHostedQdnResource } from './qortal.js';
import { buildSiteUrl } from './crossPublish/plan.js';

/** Where this site is published: what Hub reports, else the configured place. */
export function siteDeployment(config) {
  return discoverHostedQdnResource(config.deployment || { service: 'APP', name: config.admin?.qdnName || config.site?.ownerName, identifier: 'default' });
}

/**
 * Full address of a "#/" route for sharing. Hub's address bar shows only the
 * site itself. Returns "" when the site name is unknown.
 */
export function siteShareUrl(config, route) {
  const deployment = siteDeployment(config);
  return deployment.name ? buildSiteUrl({ deployment, route: String(route || '').startsWith('#/') ? route : '#/' }) : '';
}
