# Changelog

## Generic CMS 0.9.0-beta.11 — 2027-01-01

CMS-only release **cms-v0.9.0-beta.11**. See [release notes](docs/migration-studio/RELEASE-CMS-0.9.0-BETA.11.md). Desktop and Migration Publisher are unchanged; Desktop 0.8.0-beta.15 still embeds CMS 0.9.0-beta.9.

- **Fixed:** signing in, likes and comments gave up after 60 seconds while the question in Hub was still open. They now wait up to 5 minutes, and Hub asks only once.
- **Fixed:** links to Qortal names with a space open.
- The Back button of Hub opens the previous page without loading the site again, and asks first when there are unsaved changes.
- The site follows the theme of Hub, also when you change it while the site is open.
- Version 0.9.0-beta.10 was a test build and was not published.

## Migration Publisher 0.8.0-beta.6 — 2026-12-31

Publisher-only release **publisher-v0.8.0-beta.6**. See [release notes](docs/migration-studio/RELEASE-PUBLISHER-0.8.0-BETA.6.md). Desktop and Generic CMS are unchanged.

- **Fixed:** when you declined in Hub, or Hub refused for another reason such as too little QORT, the items stayed "Awaiting confirmation" and the same package could not be published again. The reason is now shown and you can press Publish again.
- **Fixed:** items that Hub reported as failed in a large site could never be sent again. **Check again** now looks at your account's transactions on the node; what never got there can be published again, 10 minutes after Hub's report or 2 hours after an upload with no answer.
- Large sites are no longer cut off after one hour.
- The local developer preview (not part of the published app) removes code from the HTML that it shows.

## 0.8.0-beta.14 — 2026-12-14

Bundle **v0.8.0-beta.14** fixes package creation in the Americas. See [release notes](docs/migration-studio/RELEASE-0.8.0-BETA.14.md). Migration Publisher 0.8.0-beta.5 and Generic CMS 0.9.0-beta.9 are unchanged.

### Desktop 0.8.0-beta.15

- **Fixed:** on computers set to a time zone in the Americas, preparation always stopped with "date not in range 1980-2099", whatever content was selected. Packages can now be made in every time zone.
- This version is for Linux and Windows. The macOS app stays at 0.8.0-beta.14 from bundle v0.8.0-beta.13 and does not have this fix yet; [INSTALL-MACOS.md](docs/migration-studio/INSTALL-MACOS.md) has a workaround.

## 0.8.0-beta.13 — 2026-12-13

Bundle **v0.8.0-beta.13** publishes the website with its own title, category and tags. See [release notes](docs/migration-studio/RELEASE-0.8.0-BETA.13.md). Generic CMS 0.9.0-beta.9 is unchanged.

### Desktop 0.8.0-beta.14

- **Category and tags.** Desktop asks for them next to the title and description, and the website is listed in Qortal with all four.
- **Publish as.** Choose WEBSITE or APP before preparation, for example when the other address of your Qortal name is already in use. New projects start with WEBSITE; existing projects keep their address.
- **Website address.** A **Copy website address** button replaces "Open website", which opened a web browser instead of Qortal Hub. Paste the address into Hub.
- **Publishing address check** suggests the other address when one is in use, and treats a deleted one as free.
- **Fixed:** the copy button in the Updates window works.
- **Fixed:** continuing a paused selection that was already complete no longer asks the WordPress site for one more page.

### Migration Publisher 0.8.0-beta.5

- **Fixed:** the website was listed as `default.zip`, without a category. It now has its own title, description, category and tags. For packages from an older Desktop, the title and description come from the website itself.
- **Fixed:** when something else was already published at the website's address, Publisher stopped with "Could not verify QDN". It now asks for your permission to replace it.

## 0.8.0-beta.12 — 2026-12-13

Bundle **v0.8.0-beta.12** is a large update of the Generic CMS, with new versions of Desktop and Publisher. See [release notes](docs/migration-studio/RELEASE-0.8.0-BETA.12.md).

### Generic CMS 0.9.0-beta.9

- **New post editor.** Images and files go where the cursor is. Cards and players look as they will in the post. There is a bar for selected text, an insert menu (type `/`), a link window and tables.
- **Larger attachments.** Up to 2000 MB per file, the Qortal Hub limit. Programs (deb, rpm, AppImage, exe, msi, dmg and more) can be attached. Readers get downloads through Hub, PDF pages, text previews, a larger video view and checksums.
- **Videos page.** An admin screen and a public page with search, sorting, playlists, likes and comments.
- **Downloads.** Keep a list of programs and versions in one place. A list in a page stays current without editing the page.
- **Listen to posts.** Add your own recording, or let the reader's device read the post aloud.
- **Share buttons** on posts, pages, galleries and videos copy the full Qortal address. **Share this page** does it for every other screen.
- **Copy for chat** on videos copies a link that plays the video inside a Qortal chat message.
- **Publishing progress.** The publish window shows the total and each large file, and checks files while Hub sends the next ones. The window can be closed once everything is sent.
- **Menus.** Appearance → Menus lists every link visitors see, also Gallery, Videos, Posts and Search. The limit is 16 items.
- **Theme switch.** Light, dark and automatic are three icons at the right edge of the header.
- **Fixed:** published files no longer stay "ambiguous"; a post with large files can be edited without downloading them first; links from SubWire and Quitter back to the site open the right page; the community chat button no longer leaves an empty tab.

### Desktop 0.8.0-beta.13

- **Publishing address.** Desktop checks the address by itself before preparation. It asks for a confirmation only when the package can replace another website or application, when another local project uses the address, or when the node cannot tell.
- **Updates** are read from the Qortal name `QortalMigrationStudio`.
- Embeds Generic CMS 0.9.0-beta.9.

### Migration Publisher 0.8.0-beta.4

- Update notices are read from the Qortal name `QortalMigrationStudio`. Publishing is unchanged.

## 0.8.0-beta.11 — 2026-12-12

Bundle **v0.8.0-beta.11** adds a first macOS version of the Desktop app. See [release notes](docs/migration-studio/RELEASE-0.8.0-BETA.11.md).

### Desktop 0.8.0-beta.12

- macOS app for Macs with Apple Silicon (M1 or newer), as a DMG and a ZIP. It is not notarized by Apple, so the user allows it once in System Settings → Privacy & Security → Open Anyway. There is no version for Intel Macs.
- On macOS, remembered WordPress passwords are encrypted files whose key is in the macOS Keychain.
- On macOS, the sign-in window's actions are in the menu bar at the top of the screen.
- Linux and Windows: no functional changes. Embeds Generic CMS 0.9.0-beta.8.

### Generic CMS 0.9.0-beta.8 and Migration Publisher 0.8.0-beta.3

- Unchanged; the published bytes are reused.

## 0.8.0-beta.10 — 2026-12-12

Bundle **v0.8.0-beta.10** adds an AppImage for Linux systems without .deb packages. See [release notes](docs/migration-studio/RELEASE-0.8.0-BETA.10.md).

### Desktop 0.8.0-beta.11

- Linux AppImage for systems without .deb packages (Fedora, openSUSE, Arch Linux and similar): one file with the same app as the .deb, started without installation. It does not need the old libfuse2 library. On systems that block the app's security sandbox (Ubuntu 23.10 and newer) it explains to use the .deb; it never starts without the sandbox.
- The update window sends AppImage users to the release page instead of offering the .deb.
- Embeds Generic CMS 0.9.0-beta.8.

### Generic CMS 0.9.0-beta.8 and Migration Publisher 0.8.0-beta.3

- Unchanged; the published bytes are reused.

## 0.8.0-beta.9 — 2026-12-12

Bundle **v0.8.0-beta.9** adds podcast audio to the import and handles websites that limit downloads. See [release notes](docs/migration-studio/RELEASE-0.8.0-BETA.9.md).

### Desktop 0.8.0-beta.10

- Podcast audio is imported with its post. Podcast plugins print the player around the post, so the audio was missing from the import. Desktop now reads the audio file from the website's RSS feed and places a player and a download link at the top of the post. Posts older than the feed are read from their own feed. A website without a podcast costs one extra request. Video enclosures are not added.
- A website that limits downloads (HTTP 429) no longer stops preparation after half a second. Desktop waits as long as the website asks, or in growing steps from 10 seconds, shows which website it is waiting for, and sends that website one request at a time. If the source website still limits after five waits, or asks for more than five minutes, preparation pauses and the message names the website and the time to wait. Files from another website that keeps limiting stay links to the original.
- The size check during planning also respects the limit, and a plan stopped by it names the website instead of a size rule.
- Embeds Generic CMS 0.9.0-beta.8.

### Generic CMS 0.9.0-beta.8 and Migration Publisher 0.8.0-beta.3

- Unchanged; the published bytes are reused.

## 0.8.0-beta.8 — 2026-12-11

Bundle **v0.8.0-beta.8** fixes three problems found in owner runtime tests. See [release notes](docs/migration-studio/RELEASE-0.8.0-BETA.8.md).

### Desktop 0.8.0-beta.9

- Windows: the app no longer shows "UNTRUSTED_SENDER — IPC request rejected from an untrusted renderer" and works in both the installed and the portable version. The check that only the app's own window may talk to the app read the Windows file address (`file:///C:/…`) as a Linux path, so it rejected every request. The packaged smoke test now makes one real request from the window, so this cannot pass unnoticed again.
- A picture or file that the website will not serve no longer stops preparation. This covers a refused file (HTTP 401/403/451, for example paywalled or hotlink-protected media), a file that is not found (404/410), an address that returns a web page instead of a file, and a file over **Maximum file size**. Such a file stays a link to the original website, and the rest of the content is packaged. The ready package lists these files and the reason for each. A refused file is not retried. Temporary errors (server errors, rate limits, network failures) still pause with **Continue saved work**.
- Publication packages stay within what Migration Publisher opens (512 MB). When the pictures and files of a content group would be larger, the package takes as many items as fit, and the rest follow in the next package after the first is verified. If one item alone is larger, preparation stops and asks you to lower **Maximum file size** or exclude that item.
- Embeds Generic CMS 0.9.0-beta.8.

### Generic CMS 0.9.0-beta.8 and Migration Publisher 0.8.0-beta.3

- Unchanged; the published bytes are reused.

## 0.8.0-beta.7 — 2026-12-11

Bundle **v0.8.0-beta.7** is the first release with a Windows version of the Desktop app. See [release notes](docs/migration-studio/RELEASE-0.8.0-BETA.7.md).

### Desktop 0.8.0-beta.8

- Windows x64: an unsigned per-user setup (`qortal-migration-studio-0.8.0-beta.8-setup-x64.exe`, no administrator rights) and a portable ZIP (`qortal-migration-studio-0.8.0-beta.8-win-x64.zip`). The files are not code-signed; SmartScreen warns on first start. Remembered WordPress credentials are encrypted with Windows DPAPI (Electron safeStorage); internal data is in `%LOCALAPPDATA%\qortal-migration-studio`; the update check uses the `win-x64` registry record. See [INSTALL-WINDOWS.md](docs/migration-studio/INSTALL-WINDOWS.md).
- Project files folder: the publication package for Migration Publisher and support files are saved in a visible folder, by default `Documents/Qortal Migration Studio`, one folder per website. The app asks once on first start (**Use this folder** or **Choose another folder…**); **Settings & help** shows the folder with **Open folder** and **Change folder…**. **Show publication package** opens the folder with the file selected. Internal project data stays in the hidden workspace; packages made earlier stay where they were. If the chosen folder cannot be written, the package is saved in the workspace as before.
- Embeds Generic CMS 0.9.0-beta.8.
- The release workflow builds the Windows files on a Windows runner and stops the release unless the Desktop tests, the engine tests used by the desktop app and a packaged smoke test pass there.

### Generic CMS 0.9.0-beta.8

- Gallery slider for visitors: a large image with Previous and Next buttons, a counter, the caption and a thumbnail strip; keyboard arrows and swipe change the image; a button opens the image full screen.
- The gallery list opened from the navigation shows a preview image, the gallery name and the number of images.
- Released without a separate owner runtime test, at the owner's request; automated tests and the build passed.

### Migration Publisher 0.8.0-beta.3

- Unchanged; the runtime-accepted bytes from `publisher-v0.8.0-beta.3` are reused.

## Generic CMS 0.9.0-beta.7 — 2026-12-11

- A Qortal name with several imported catalogs shows the newest readable catalog instead of the error "No CMS catalog manifest could be read". The owner sees which catalog is shown and can choose another in Admin → Content connection.
- A name with no connected catalog shows a plain message instead of an empty list of tried manifests.
- Owner runtime test passed. Desktop DEB and Publisher are unchanged; Desktop 0.8.0-beta.7 still embeds CMS 0.9.0-beta.6.

## 0.8.0-beta.6 — 2026-12-11

Bundle **v0.8.0-beta.6** puts the current three components in one release, so the QDN update registry can announce them together.

- Desktop **0.8.0-beta.7**: embeds Generic CMS 0.9.0-beta.6 for new sites. No other Desktop or engine change.
- Migration Publisher **0.8.0-beta.3**: unchanged; the runtime-accepted bytes from `publisher-v0.8.0-beta.3` are reused.
- Generic CMS **0.9.0-beta.6**: unchanged; the runtime-accepted bytes from `cms-v0.9.0-beta.6` are reused.

## Migration Publisher 0.8.0-beta.3 — 2026-12-11

- One Hub approval publishes the whole site in dependency order (up to 200 items per approval; larger sites in groups that follow each other without waiting). Earlier versions sent one dependency layer per approval and waited for chain confirmation between layers.
- One QDN search replaces the per-item status check before upload; only existing items are read and compared, four at a time.
- Confirmation runs in the background, in parallel and without pauses, and never uploads again.
- Simplified publish card: site name, items, size, fee and the number of approvals; one Publish button; a clear Replace and publish prompt for changed items.
- Owner runtime test passed in Qortal Hub (51 items, one approval). Desktop DEB and CMS are unchanged.

## Generic CMS 0.9.0-beta.6 — 2026-12-11

- WordPress-style administration as its own full-screen workspace: toolbar, collapsible side menu, Dashboard, Posts and Pages list tables, the classic edit screen, Categories, Tags, Media Library, Galleries, Appearance → Menus, Users and Settings.
- Edit and delete for every term, media file and gallery. Imported terms and media change through owner overrides in the CMS index and can be restored; imported QDN resources are never rewritten.
- Coauthor system: the owner approves coauthors, who publish with their own Qortal names and connect their own Publisher catalogs.
- Staged catalog loading with shared, parallel reads.
- Owner runtime test passed for RC.1. The byte-identical accepted ZIP is published as CMS 0.9.0-beta.6. Desktop DEB and Publisher are unchanged.

## 0.8.0-beta.5 — 2026-12-10

Bundle release `v0.8.0-beta.5` with all three current downloads: Desktop
**0.8.0-beta.6** (new), Generic CMS **0.9.0-beta.5** (new) and Migration
Publisher **0.8.0-beta.2** (unchanged; the published ZIP is reused byte for
byte and this source rebuilds it identically).
See [release notes](docs/migration-studio/RELEASE-0.8.0-BETA.5.md).

### Desktop 0.8.0-beta.6

- Post and page index entries now carry `published_at`, `created_at`,
  `updated_at`, `excerpt`, `category_ids` and `tag_ids` from each item's own
  content, so CMS catalogs list imported posts with dates and categories and
  sort them correctly. The fix is in the Desktop engine that builds the
  handoff; republish the affected indexes to apply it to an existing site.
- Exclude owner-chosen WordPress items by numeric ID in the guided and
  advanced setup. Excluded IDs are sent to WordPress as `exclude`, are never
  requested, and are refused by the planner even when an older scan lists them.
- Guided **Content options**: **Content only** (publish no application bundle
  and leave an existing APP under the name untouched), **Items per publication
  package** (1–1000) and **Maximum files per preparation**.
- Security: the engine uses `tar` 8.1.7 (was 7.5.23, high-severity symlink,
  PAX and denial-of-service advisories). Backup restore keeps its full
  pre-extraction listing check and a second check in the extraction filter;
  new tests cover traversal, absolute, backslash, dot-segment, control
  character, PAX path/linkpath, symlink chain, hard link, FIFO and duplicate
  entries. `css-what` is pinned to 8.1.0 under `cheerio` (moderate advisories).
  The engine runtime and Desktop production audits report no findings.
- Embeds Generic CMS 0.9.0-beta.5. See
  [Desktop notes](docs/migration-studio/RELEASE-DESKTOP-0.8.0-BETA.6.md).

### Generic CMS 0.9.0-beta.5

- Security: `pdfjs-dist` 6.5.438 (was 5.7.284, which could run JavaScript from
  a malicious PDF) and DOMPurify 3.5.1 (`SAFE_FOR_TEMPLATES` bypasses). A new
  test extracts text from real PDFs through the bundled pdfjs build.
- The default template build fails if a site-specific name is bundled.
- Development only: Vitest 5 (fixes Vitest/tinypool advisories); not shipped.

### Build tooling

- Root and Publisher build dependencies updated within their ranges (vite,
  postcss, undici); `npm audit` reports no findings for the root, Publisher,
  CMS, engine runtime and Desktop production trees. Desktop's development
  audit still reports `tar` 7, `glob` and `minimatch` inside
  `electron-builder` 26.18 (latest), which has no fixed release; they process
  only this project's own build inputs and are not shipped.
- `reuse-qapps.mjs` reuses an unchanged Q-App from the release that ships that
  exact file (checked against its SHA256SUMS, manifest and GitHub digest) and
  only after the committed source rebuilds the same bytes. A changed Q-App is
  built from source and must rebuild byte-identically.
- The packaged acceptance suites (guided, functional A–J, bounded-scan and
  handoff) now drive the guided studio that the app has shown since
  Desktop 0.8.0-beta.5, through a shared driver
  (`scripts/release/guided-driver.mjs`). Their release gates and assertions
  are unchanged in scope; with `--rootfs=/` they start Xvfb from `PATH`.

## Desktop 0.8.0-beta.5 — owner accepted 2026-11-28

Owner runtime test passed. Integrate the guided project management and simplified
WordPress login fixes and promote the exact accepted DEB under
`desktop-v0.8.0-beta.5`. No rebuild or expensive functional test replay.
Publisher 0.8.0-beta.2 and Generic CMS 0.9.0-beta.4 remain unchanged.
See [release notes](docs/migration-studio/RELEASE-DESKTOP-0.8.0-BETA.5.md).

## Unpublished Desktop 0.8.0-beta.5 owner trial - 2026-11-27

- Restore beta.2's normal username/password form submission. Merely referencing a CAPTCHA plugin no longer blocks login before the server checks the account.
- Hide optional website-window sign-in under Trouble signing in?; the normal flow uses one connection button and no extra window.
- Retain session redirect/nonce fixes, Home navigation and project-management changes. Publisher/CMS unchanged; no commit or push.

## Unpublished Desktop 0.8.0-beta.4 owner trial - 2026-11-27

- Restore three access methods; add isolated manual website login for CAPTCHA/two-factor.
- Correct session redirects and REST nonce handling; keep credentials off project files.
- Add persistent top-left Projects / Home navigation and prior-publication checking.

- Guided project center with archive/reactivation and recoverable local removal.
- Shared preparation state, new/changed/older content paths, automatic media preparation,
  corrected update checkpoint coverage and explicit continuation between groups.
- Project/WordPress/destination settings, destination collision review and controlled
  correction of packages explicitly confirmed never submitted to Hub.
- Publisher and CMS source are unchanged; no commit, push or public release.
- See `docs/migration-studio/DESKTOP-PROJECTS-TESTING.md` for testing and limitations.


## Generic CMS 0.9.0-beta.4 — 2026-11-24

- Resolve captured video bytes before rewriting Q-Tube identifiers; include each file once in the same approved publication batch.
- Save attachment Blobs and posters in owner/deployment-scoped IndexedDB, restore them with local drafts, and warn when storage is unavailable or full.
- Check all attachments before approval; support remote attachments, changing posters without the original video and adopting existing QDN videos into Q-Tube with verified downloads.
- Preserve the publication timestamp across failed/unconfirmed retries. Stream hash verification for fixed Q-Tube video coordinates instead of accepting an older READY video.
- Deduplicate repeated attachment nodes, keep captures after cancelled/failed attempts, and refuse silent loss of a missing local featured image.
- Owner runtime test passed for RC.1. Publish the byte-identical accepted ZIP as CMS 0.9.0-beta.4; no tests are repeated during finalization. Publisher and Desktop DEB are unchanged.


## Generic CMS 0.9.0-beta.3 — 2026-11-23

- RC.2: explicitly request `mode=ALL` on direct and Hub metadata search; avoid hiding older import catalogs behind newer settings documents. Reproduced against the reported owner's public QDN metadata; add default-mode-collapse and Hub-fallback regression tests.
- Discover owner-published import catalogs without a bundled project configuration; support CMS-before-import and import-before-CMS deployment.
- Share content connections across APP and WEBSITE under the same Qortal name and deployment identifier. Never guess between several imported projects.
- Add owner-only Content connection selection and refresh, with an optional public `qms-cms-connection@1` document and exact read-back verification.
- Preserve CMS-first native posts when an import is connected; retain imported text/image edits through the existing overlay contract. Keep custom-template visual defaults separate from content binding.
- Fix empty-tagline configuration validation and remount the editor when the connected site changes.
- Owner runtime test passed for RC.2. Publish its byte-identical ZIP as the independent CMS 0.9.0-beta.3 release. Publisher and Desktop DEB are unchanged.

## Publisher 0.8.0-beta.2 — 2026-11-23

- Automatic active-account and package-name ownership checks; refresh before signing.
- Modern responsive publication workspace with scrolling resource panel, search, filters, bounded rendering and expandable technical details.
- Transitive dependency selection and safe ordering; pending-upload protection persists across repeated attempts and recovery.
- Honest first-run upload/verification summaries, read-only reconciliation, separate receipt timestamps, locked in-progress controls and reset approvals.
- Structured partial Hub responses, exact remote checks and size-aware confirmation waits.
- ZIP metadata limits before decompression, nested CMS compatibility and worker-based import.
- Grouped Hub requests retain the 20-resource cap and dependency boundaries. Hub controls session permissions; a single window for every package is not promised.
- Owner runtime test passed for RC.1. Publish the byte-identical accepted ZIP as `publisher-v0.8.0-beta.2`; Desktop DEB and CMS remain unchanged, with strict component checks and public download verification.


## Generic CMS 0.9.0-beta.2 — 2026-11-23

Publish the runtime-accepted post quick actions in all eight templates: QDN likes with one resource per name and post, canonical link copying and on-demand plain-text comments with author editing. Preserve failed drafts and retry identities, validate resource authors and isolate site/post scopes. Add a CMS-only publication workflow with immutable assets and public checksum verification. Desktop 0.8.0-beta.2 and Publisher 0.8.0-beta.1 remain unchanged at v0.8.0-beta.4.

## 0.8.0-beta.4 — Desktop 0.8.0-beta.2 — 2026-11-23

Publish the runtime-accepted guided Desktop beta.2 from clean committed source, with verified DEB downloads, checksums and release evidence. Publisher 0.8.0-beta.1 and Generic CMS 0.9.0-beta.1 are reused byte-identically. Add a GitHub Actions publication workflow, keeping all existing release gates blocking. Preserve typed errors across Electron context isolation so stale project locks offer recovery after restart.

## Desktop 0.8.0-beta.2 — runtime accepted 2026-11-23 (unpublished package)

- Add a guided URL-first workflow with durable local preparation, automatic ZIP export and publication receipt verification.
- Continue larger selections in publication-safe groups and retain existing project identities.
- Add text/picture previews, download controls, project backup/restore, accessible small-screen layout and in-app help.
- Repair pause/cancel controls, preview invalidation, approved plan persistence, node configuration and credential timeouts.
- Stream ZIP export, bound QDN response reads, and update Electron/build tooling.
- Repair DEB component-version handling and explicitly separate unpublished test builds from public release documentation.
- Owner runtime test passed on 2026-11-23; main integration and GitHub follow-up are approved. The accepted DEB remains byte-identical; public download links are updated only after release publication and hash verification.



All release-facing changes to Qortal Migration Studio are recorded here. The
release contract requires a heading entry for the exact released version before
an artifact may be published.

## Generic CMS 0.9.0-beta.1 — 2026-11-18

Generic CMS template-system source and handoff release. Desktop and Migration
Publisher remain **0.8.0-beta.1**; their code and artifacts are unchanged. This
entry records the approved CMS template developments; no GitHub release, tag or
QDN publication is created by it.

The CMS now has a reusable presentation registry with eight selectable templates:
**Default** (the original appearance), **Magazine / News**, **Portfolio**,
**Documentation / Knowledge Base**, **Photography / Gallery**, **Business /
Services**, **Video / Media** and **Personal Journal**. Owners choose the template
in **Admin → Site settings → Appearance**; switching templates preserves posts,
pages, media, links, navigation and all publishing behaviour. CMS data,
sanitization, search, owner verification and publication stay in the shared core.

Verification for this source state: 44 template test files / 420 tests passed,
typecheck passed, and the root-layout Q-App bundle validator passed (7 files).

## 0.8.0-beta.3 — 2026-11-17

Generic CMS **0.8.0-beta.4** artifact release. Desktop and Publisher remain **0.8.0-beta.1**. Adds an optional
Qortal community-chat navigation destination using the documented
`qortal://use-group/action-join/groupid-127` Hub link with a copyable fallback;
a compact accessible Back to Top control; owner-only deletion of CMS-authored
posts with explicit confirmation, stable-identifier tombstone, index/search/
sections cleanup and honest non-erasure wording; taxonomy suggestions while
editing and owner-side category/tag rename and delete for CMS-authored content;
the configured tagline in the compact mobile header; and a post-editor author
default from the configured public author with preserved overrides. Desktop and
Publisher are unchanged. No tag, release or QDN publication accompanies this
entry.

## 0.8.0-beta.3 (previous code release) — 2026-11-17

Generic CMS **0.8.0-beta.3** source release. Desktop and Migration Publisher
remain **0.8.0-beta.1**; their artifacts are unchanged. The QMS bundle version
and tag remain **0.8.0-beta.2**. Adds the hamburger header and menu reorder,
subpages/sections, one combined Hub confirmation, lazy admin chunk, text colors,
attachments with text/PDF preview, optional Q-Tube/SubWire/Quitter
cross-publication (public and permanent content, Markdown losses, WebP cover,
Q-Tube video once), and per-account isolation of local drafts. Known limitations
are listed in `RELEASE-0.8.0-BETA.3.md`. The three-artifact gate was not run for
this code release because the unchanged desktop beta.1 evidence files are not in
this checkout.

## 0.8.0-beta.2 — 2026-11-15

Generic CMS **0.8.0-beta.2**. Desktop and Migration Publisher remain
**0.8.0-beta.1** (unchanged). This release includes the approved cumulative CMS
fixes: Android featured-image publication (BUG-01), native catalog loading and
duplicate homepage title removal (BUG-02), canonical/legacy native-index
identity and public navigation during catalog errors (BUG-03), removal of
non-blocking public warning banners (BUG-04), and removal of the unused
Adoption interface from Admin Overview. Existing browser-local adoption records
and QDN content are untouched.

Release assets and hashes are published with tag `v0.8.0-beta.2`.

## 0.8.0-beta.1 — 2026-11-11

Public unsigned beta release. Qortal Migration Studio Desktop, Migration
Publisher and Generic CMS are each versioned `0.8.0-beta.1`. This delivery
does not alter product behavior, interfaces, data contracts, or QDN workflow;
it publishes refreshed package identities and separate practical end-user
manuals for the Desktop, Publisher and Generic CMS.

## 0.8.0-rc.7 — 2026-11-11

Unsigned amd64 release candidate. Imported WordPress post cards now project a
verified QDN image into the shared Generic CMS posts index: the explicit
WordPress featured image wins, otherwise the first resolved article-body image
is used, otherwise the card has no image. The index never falls back to an
external source URL and does not create another media resource. This shared
index drives both the Home and Posts card surfaces.

Desktop/engine is `0.8.0-rc.7`; the bundled Migration Publisher remains
`0.8.0-alpha.3` and Generic CMS remains `0.8.0-alpha.10`. Exact release asset
hashes, provenance and SBOM are published with tag `v0.8.0-rc.7`.

## 0.8.0-rc.2 — 2026-11-08

Private unsigned release candidate. Fixes:

- **BUG-005 plan race:** entering Plan Review from Import preferences now runs a
  single-flight `plan.create` preview with a request epoch. One trigger produces
  one run, and a successful preview clears any stale planning error.
- **NASA quick-scan undercount:** a quick scan requests one full 100-row REST
  page while indexing only the requested window. Sources with short REST pages
  no longer look like local index loss; a genuine short page is reported as
  `SOURCE_UNDER_RETURNED` with requested/scanned/available counts.
- **BUG-004 IPC allowlist:** the shared IPC validator preserves the explicit
  scan mode, bounded selection, `includeTerms`, `includeAssets` and
  `progressEvery` fields instead of silently dropping them.

Documentation and evidence: packaged controls A–J and the H handoff gate passed
against `qortal-migration-studio_0.8.0-rc.2_amd64.deb` (SHA-256
`344941454765132e99331818e1043594d2cf5ad9d220490de96459a3f2693cd7`), built from
commit `2c61ba7b80b0cbf6d3d90f274346b93c78e90c13`.

## 0.8.0-rc.1 — 2026-11-08

Private unsigned acceptance candidate. Fixed the source-scan IPC allowlist
(BUG-004) so Quick scan and Full inventory can start, and rebuilt the Debian
package. Superseded by rc.2.

## 0.8.0-alpha.13 — 2026-11-08

Private alpha. Bounded discovery, packaged functional acceptance, Publisher
handoff/receipt verification, generic CMS featured images and slug integrity.

## 0.8.0-alpha.12 and earlier

See the release notes under `docs/migration-studio/` and the corresponding
GitHub prereleases.
