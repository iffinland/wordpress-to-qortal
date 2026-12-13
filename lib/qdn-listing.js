/**
 * How a website is listed on Qortal: title, description, category and tags.
 *
 * Shared by the engine, the Desktop form and the Publisher, so this module has
 * no dependencies. The limits are the ones Qortal Core applies: it cuts the
 * title and description to 80 and 240 UTF-8 bytes and drops a tag longer than
 * 20 characters. Applying them here shows the user what will be kept.
 */
export const LISTING_TITLE_MAX_BYTES = 80;
export const LISTING_DESCRIPTION_MAX_BYTES = 240;
export const LISTING_TAG_MAX_LENGTH = 20;
export const LISTING_MAX_TAGS = 5;

/** Qortal Core's categories, as `GET /arbitrary/categories` lists them. */
export const LISTING_CATEGORIES = Object.freeze([
  ['ART', 'Art and Design'],
  ['AUTOMOTIVE', 'Automotive'],
  ['BEAUTY', 'Beauty'],
  ['BOOKS', 'Books and Reference'],
  ['BUSINESS', 'Business'],
  ['COMMUNICATIONS', 'Communications'],
  ['CRYPTOCURRENCY', 'Cryptocurrency and Blockchain'],
  ['CULTURE', 'Culture'],
  ['DATING', 'Dating'],
  ['DESIGN', 'Design'],
  ['ENTERTAINMENT', 'Entertainment'],
  ['EVENTS', 'Events'],
  ['FAITH', 'Faith and Religion'],
  ['FASHION', 'Fashion'],
  ['FINANCE', 'Finance'],
  ['FOOD', 'Food and Drink'],
  ['GAMING', 'Gaming'],
  ['GEOGRAPHY', 'Geography'],
  ['HEALTH', 'Health'],
  ['HISTORY', 'History'],
  ['HOME', 'Home'],
  ['KNOWLEDGE', 'Knowledge Share'],
  ['LANGUAGE', 'Language'],
  ['LIFESTYLE', 'Lifestyle'],
  ['MANUFACTURING', 'Manufacturing'],
  ['MAPS', 'Maps and Navigation'],
  ['MUSIC', 'Music'],
  ['NEWS', 'News'],
  ['OTHER', 'Other'],
  ['PETS', 'Pets'],
  ['PHILOSOPHY', 'Philosophy'],
  ['PHOTOGRAPHY', 'Photography'],
  ['POLITICS', 'Politics'],
  ['PRODUCE', 'Products and Services'],
  ['PRODUCTIVITY', 'Productivity'],
  ['PSYCHOLOGY', 'Psychology'],
  ['QORTAL', 'Qortal'],
  ['SCIENCE', 'Science'],
  ['SELF_CARE', 'Self Care'],
  ['SELF_SUFFICIENCY', 'Self-Sufficiency and Homesteading'],
  ['SHOPPING', 'Shopping'],
  ['SOCIAL', 'Social'],
  ['SOFTWARE', 'Software'],
  ['SPIRITUALITY', 'Spirituality'],
  ['SPORTS', 'Sports'],
  ['STORYTELLING', 'Storytelling'],
  ['TECHNOLOGY', 'Technology'],
  ['TOOLS', 'Tools'],
  ['TRAVEL', 'Travel'],
  ['UNCATEGORIZED', 'Uncategorized'],
  ['VIDEO', 'Video'],
  ['WEATHER', 'Weather']
].map(([id, name]) => Object.freeze({ id, name })));

const oneLine = (value) => typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';

/** Text cut to a number of UTF-8 bytes without breaking a character. */
export function cutBytes(value, maxBytes) {
  const encoder = new TextEncoder();
  let bytes = 0;
  let out = '';
  for (const char of value) {
    bytes += encoder.encode(char).length;
    if (bytes > maxBytes) break;
    out += char;
  }
  return out.trim();
}

/** A known category id, or an empty string. */
export function listingCategory(value) {
  const id = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return LISTING_CATEGORIES.some((entry) => entry.id === id) ? id : '';
}

/** Tags from a comma-separated text or a list: no "#", no duplicates. */
export function splitTags(value) {
  const entries = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[,;\n]/u) : [];
  const seen = new Set();
  const out = [];
  for (const entry of entries) {
    const tag = oneLine(entry).replace(/^#+\s*/u, '');
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

/** What Qortal would not keep of these tags, in words for the user; '' when all fit. */
export function tagProblem(value) {
  const tags = splitTags(value);
  const long = tags.find((tag) => tag.length > LISTING_TAG_MAX_LENGTH);
  if (long) return 'The tag "' + long.slice(0, 60) + '" is too long. A tag can have up to ' + LISTING_TAG_MAX_LENGTH + ' characters.';
  if (tags.length > LISTING_MAX_TAGS) return 'Use up to ' + LISTING_MAX_TAGS + ' tags.';
  return '';
}

/** The listing as Qortal keeps it. Empty fields are left out. */
export function siteListing({ title, description, category, tags } = {}) {
  const listing = {};
  const cleanTitle = cutBytes(oneLine(title), LISTING_TITLE_MAX_BYTES);
  const cleanDescription = cutBytes(oneLine(description), LISTING_DESCRIPTION_MAX_BYTES);
  const cleanCategory = listingCategory(category);
  const cleanTags = splitTags(tags).filter((tag) => tag.length <= LISTING_TAG_MAX_LENGTH).slice(0, LISTING_MAX_TAGS);
  if (cleanTitle) listing.title = cleanTitle;
  if (cleanDescription) listing.description = cleanDescription;
  if (cleanCategory) listing.category = cleanCategory;
  if (cleanTags.length > 0) listing.tags = cleanTags;
  return listing;
}
