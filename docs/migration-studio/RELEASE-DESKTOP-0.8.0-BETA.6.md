# Qortal Migration Studio Desktop 0.8.0-beta.6 — release candidate

**Status: unpublished release candidate (RC.1), awaiting owner runtime test.**
This is a local owner test build. It is not a GitHub release and not a public
download, and the QDN update registry does not advertise it. Public links stay
on Desktop 0.8.0-beta.5 until the owner approves publication.

Publisher **0.8.0-beta.2** and Generic CMS **0.9.0-beta.4** are unchanged. Their
source inputs have no changes since their release tags, and their ZIPs rebuilt
from this source match the published SHA-256 byte for byte.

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
  fails if a site-specific name is bundled. The bundled CMS is byte-identical
  to CMS 0.9.0-beta.4, so the CMS version is not changed.

## Install

Close the old QMS before installing. Existing local projects are preserved.

```bash
sudo apt install ./qortal-migration-studio_0.8.0-beta.6_amd64.deb
```

The package is unsigned, Linux amd64, for Debian/MX/Ubuntu targets.

## Candidate artifact

The RC artifact identity (file name, size and SHA-256) is recorded in the
release candidate section below once it is built.
