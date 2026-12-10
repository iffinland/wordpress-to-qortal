# Qortal Migration Studio 0.8.0-beta.5 — Desktop beta.6 and CMS beta.5

<!-- qms-release-version: 0.8.0-beta.5 -->

Bundle release **v0.8.0-beta.5** puts the three current downloads in one
GitHub prerelease:

| Component | Version | File | Status in this release |
| --- | --- | --- | --- |
| Qortal Migration Studio (Linux .deb) | **0.8.0-beta.6** | `qortal-migration-studio_0.8.0-beta.6_amd64.deb` | New, built from clean source |
| Migration Publisher (Q-App ZIP) | **0.8.0-beta.2** | `qortal-migration-publisher-v0.8.0-beta.2.zip` | Unchanged; the published bytes are reused (SHA-256 `49c1f85f5c0fef091b157c0d9cd219056b981a2b4f6fb264e53fb58fef69014d`), and this source rebuilds them byte for byte |
| Generic CMS (Q-App ZIP) | **0.9.0-beta.5** | `qortal-migration-generic-cms-v0.9.0-beta.5.zip` | New, built from clean source |

The packages are **unsigned** beta builds. The DEB is amd64 only.

## Desktop 0.8.0-beta.6

- **Listing fields in post and page index entries.** Each entry carries
  `published_at`, `created_at`, `updated_at`, `excerpt`, `category_ids` and
  `tag_ids`, taken from the item's own content, never from the QDN
  publication time. Generic CMS catalogs can list imported posts with dates
  and categories and sort them correctly. Republish the indexes of an
  existing site to apply the fix.
- **Exclude WordPress items by ID** (guided and advanced setup). Excluded IDs
  are sent to WordPress as `exclude`, are never requested, and the planner
  refuses them even when an older scan still lists them.
- **Guided Content options:** **Content only** (no application bundle is
  published; an existing APP under the name is left untouched), **Items per
  publication package** (1–1000) and **Maximum files per preparation**.
- **Security: project backup restore.** The engine now uses `tar` 8.1.7,
  which fixes the symlink-escape, PAX-header and denial-of-service advisories
  in `tar` 7. Restore still lists the whole archive first and refuses absolute
  paths, `..`, `.` segments, backslashes, control characters, duplicates,
  symbolic and hard links, devices and FIFOs before anything is written. The
  extraction filter refuses the same entries again as a second line of
  defence.
- **Security: HTML parsing.** `css-what` is pinned to 8.1.0 under `cheerio`,
  which fixes the selector-injection and stack-overflow advisories.
- The embedded Generic CMS is 0.9.0-beta.5.

## Generic CMS 0.9.0-beta.5

- **Security: PDF previews.** `pdfjs-dist` 6.5.438 replaces 5.7.284, which
  could run JavaScript from a malicious PDF (advisory range `>=5.6.83
  <6.2.108`). PDF text previews still load only when a reader opens one.
- **Security: HTML sanitizing.** DOMPurify 3.5.1 fixes the
  `SAFE_FOR_TEMPLATES` bypasses.
- The default template build fails if a site-specific name is bundled.
- The test runner moves to Vitest 5. This is not shipped in the ZIP.
- No visible UI change; the user manual is unchanged.

## Migration Publisher 0.8.0-beta.2

Unchanged. The ZIP is the runtime-accepted beta.2 file, reused byte for byte.

## Install or upgrade

Close the old QMS first. Existing local projects are preserved; keep a
project backup before upgrading a beta.

```bash
sha256sum -c SHA256SUMS --ignore-missing
sudo apt install ./qortal-migration-studio_0.8.0-beta.6_amd64.deb
```

No Node.js, npm, Git or compiler is needed on the target computer.

Downloading a Publisher or CMS ZIP does not publish it. Deployment and fees
need wallet approval in Qortal Hub. The Generic CMS can be published as an APP
or a WEBSITE where supported. To update an existing site's CMS, keep its
`qms-cms-config.json` in the new bundle.

## Verification

The release workflow built the DEB and the CMS ZIP from the tagged commit. It
ran the engine, Desktop and CMS suites, the packaged guided, functional,
bounded-scan and handoff acceptance, the security gate, clean-checkout
reproducibility, the three-artifact gate, SBOM and provenance generation, and
then downloaded every public asset again and checked its size and SHA-256. The
artifact table at the top of these notes lists each file's size and SHA-256.
`provenance.intoto.json` records the source commit.

QMS never holds wallet keys and never signs QDN transactions.
