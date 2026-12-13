import React from 'react';
import { LISTING_CATEGORIES, LISTING_MAX_TAGS, tagProblem } from '../../../../lib/qdn-listing.js';
import type { ProjectDocument } from '../../shared/types.js';
import { Field } from './Common.js';
import { siteAddress } from './SiteAddress.js';

/** The project's saved website settings, also from the older setup wizard; null for a new project. */
export function storedWebsite(project: ProjectDocument): Record<string, unknown> | null {
  const settings = project.settings ?? {};
  return (settings.website ?? (settings.desktopWizard as Record<string, unknown> | undefined)?.website ?? null) as Record<string, unknown> | null;
}

/**
 * New projects are published as WEBSITE. A project with saved website settings
 * keeps its own service, and one saved without a service was prepared as APP,
 * so an update never moves an existing site to another address.
 */
export function websiteService(project: ProjectDocument): string {
  const website = storedWebsite(project);
  return website ? String(website.service ?? 'APP').toUpperCase() : 'WEBSITE';
}

/** Each Qortal name has one WEBSITE and one APP address; the user picks the free one. */
export function ServiceField({ name, service, onService }: { name: string; service: string; onService: (value: string) => void }) {
  return <Field label="Publish as" hint={'Address: ' + siteAddress({ service, name: name.trim() || 'your name' }) + ' — Each name has one WEBSITE and one APP. If one is already in use, choose the other to keep what is there.'}>
    <select value={service} onChange={(event) => onService(event.target.value)}>
      <option value="WEBSITE">WEBSITE (recommended)</option>
      <option value="APP">APP</option>
    </select>
  </Field>;
}

/** How the website is listed on Qortal, next to its title and description. */
export function ListingFields({ category, onCategory, tags, onTags }: { category: string; onCategory: (value: string) => void; tags: string; onTags: (value: string) => void }) {
  return <>
    <Field label="Category (optional)" hint="Helps people find your website in Qortal.">
      <select value={category} onChange={(event) => onCategory(event.target.value)}>
        <option value="">No category</option>
        {LISTING_CATEGORIES.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
      </select>
    </Field>
    <Field label="Tags (optional)" hint={'Up to ' + LISTING_MAX_TAGS + ' words, separated by commas. For example: news, history'} error={tagProblem(tags) || undefined}>
      <input value={tags} onChange={(event) => onTags(event.target.value)} maxLength={200} aria-invalid={Boolean(tagProblem(tags))} />
    </Field>
  </>;
}
