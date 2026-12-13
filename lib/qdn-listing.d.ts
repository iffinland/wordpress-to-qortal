export interface SiteListing {
  title?: string;
  description?: string;
  category?: string;
  tags?: string[];
}
export const LISTING_TITLE_MAX_BYTES: number;
export const LISTING_DESCRIPTION_MAX_BYTES: number;
export const LISTING_TAG_MAX_LENGTH: number;
export const LISTING_MAX_TAGS: number;
export const LISTING_CATEGORIES: ReadonlyArray<{ readonly id: string; readonly name: string }>;
export function cutBytes(value: string, maxBytes: number): string;
export function listingCategory(value: unknown): string;
export function splitTags(value: unknown): string[];
export function tagProblem(value: unknown): string;
export function siteListing(input?: { title?: unknown; description?: unknown; category?: unknown; tags?: unknown }): SiteListing;
