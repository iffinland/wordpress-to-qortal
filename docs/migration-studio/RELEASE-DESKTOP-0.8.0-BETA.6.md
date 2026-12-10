# Qortal Migration Studio Desktop 0.8.0-beta.6

Desktop 0.8.0-beta.6 is published in the GitHub bundle prerelease
**v0.8.0-beta.5**, with Generic CMS **0.9.0-beta.5** and the unchanged Migration
Publisher **0.8.0-beta.2**. See the [bundle release notes](RELEASE-0.8.0-BETA.5.md).
The package is unsigned and built from clean committed source.

## Changes since Desktop 0.8.0-beta.5

- **Listing fields in post and page index entries.** Each entry now carries
  `published_at`, `created_at`, `updated_at`, `excerpt`, `category_ids` and
  `tag_ids`, taken only from the item's own content payload and never from the
  QDN publication time. Term ids use the same key as the categories and tags
  indexes. Generic CMS catalogs can then list imported posts with dates and
  categories and sort them correctly. The handoff is built by the Desktop
  engine, so this ships in the DEB; the Publisher Q-App only uploads it.
  Republish the indexes of an existing site to apply the fix.
- **Exclude WordPress items by ID** (guided and advanced setup). Numeric IDs
  are sent to the WordPress REST API as `exclude`, so the items are never
  requested, and the planner refuses to plan them even when an older scan
  still lists them.
- **Guided Content options:** **Content only** (`website.cms = 'none'`: no
  application bundle is published, and an existing APP under the name is
  left untouched), **Items per publication package** (1–1000) and **Maximum
  files per preparation** (`disk.maxFilesPerRun`).
- **Site-neutral Generic CMS build check.** The default CMS template build now
  fails if a site-specific name is bundled.
- **Embedded Generic CMS 0.9.0-beta.5** (pdfjs-dist 6 and DOMPurify 3.5
  security updates).
- **Project backup restore on tar 8.** The engine moves from `tar` 7.5.23 to
  8.1.7, which fixes the symlink-escape, PAX-header and denial-of-service
  advisories. Restore still lists every entry first and refuses absolute
  paths, `..`, `.` segments, backslashes, control characters, duplicates,
  links, devices and FIFOs before anything is written; the extraction filter
  refuses them again. `css-what` is pinned to 8.1.0 under `cheerio`.

## Install

Close the old QMS before installing. Existing local projects are preserved.

```bash
sudo apt install ./qortal-migration-studio_0.8.0-beta.6_amd64.deb
```

The package is unsigned, Linux amd64, for Debian/MX/Ubuntu targets.

## Artifact

The file name, size and SHA-256 are listed in the v0.8.0-beta.5 release notes
and its `SHA256SUMS`.
