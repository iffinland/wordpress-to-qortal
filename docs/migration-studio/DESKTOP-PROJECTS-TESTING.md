# QMS Desktop 0.8.0-beta.15 — guided project management

Download `qortal-migration-studio_0.8.0-beta.15_amd64.deb` (Linux) or
`qortal-migration-studio-0.8.0-beta.15-setup-x64.exe` (Windows) from the bundle
prerelease [v0.8.0-beta.14](https://github.com/iffinland/wordpress-to-qortal/releases/tag/v0.8.0-beta.14). It is an unsigned public
beta built from clean committed source; the Windows files are not code-signed
(see [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md)). On a Mac, the current version is
still 0.8.0-beta.14 (see [INSTALL-MACOS.md](INSTALL-MACOS.md)). Migration
Publisher 0.8.0-beta.6 and Generic CMS 0.9.0-beta.11 are separate releases; see the
[README](../../README.md) for the downloads.

## New in beta.15

- **Fixed:** on computers set to a time zone in the Americas, every package
  stopped with "date not in range 1980-2099". Choose **Continue saved work**
  after the update. This version is for Linux and Windows; for a Mac, see the
  time zone note in [INSTALL-MACOS.md](INSTALL-MACOS.md).

## New in beta.14

- **Category and tags.** The destination step also asks for a category and tags.
  Migration Publisher 0.8.0-beta.5 publishes the website with them and with its
  own title. Earlier versions listed the website as `default.zip`.
- **Publish as.** Choose WEBSITE or APP, for example when the other address of
  your Qortal name is already in use. New projects start with WEBSITE; existing
  projects keep their address.
- **Website address.** When everything is verified, **Copy website address**
  copies the address to paste into Qortal Hub. It replaces the button that opened
  the website in a web browser.

## New in beta.13

- **Publishing address.** Desktop checks the Qortal address by itself before
  preparation. It asks you to confirm only when the package can replace another
  website or application, when another local project uses the address, or when
  the node cannot tell.
- **Updates** are announced by the Qortal name `QortalMigrationStudio`.
- **New websites** get Generic CMS 0.9.0-beta.9, with a new editor, a Videos
  page, download lists and Share buttons.

## New in beta.12

- **macOS version.** The same app for Macs with Apple Silicon (M1 or newer), as
  a DMG and as a ZIP. It is a first test version. macOS blocks the first start;
  [INSTALL-MACOS.md](INSTALL-MACOS.md) shows how to allow the app.
- **Remembered WordPress passwords on a Mac** are encrypted, and the key is in
  the macOS Keychain.

## New in beta.11

- **AppImage for Linux.** One file with the same app for Fedora, openSUSE, Arch
  Linux and other systems without .deb packages. Allow it to run and start it;
  nothing is installed. See [INSTALL-LINUX.md](INSTALL-LINUX.md).
- **Updates.** When you use the AppImage, the update window opens the release
  page, where you download the new AppImage.

## New in beta.10

- **Podcast audio.** If the website publishes a podcast, the audio file of each
  selected post is imported with it. A player and a download link appear at the
  top of the post. Select and prepare posts again to add audio to posts that you
  imported earlier.
- **Websites that limit downloads.** Desktop waits when a website answers with
  HTTP 429, shows which website it is waiting for, and continues by itself. If
  the website still limits downloads after several waits, preparation pauses and
  tells you how long to wait before **Continue saved work**.

## New in beta.9

- **Windows fix.** The installed and the portable Windows app no longer stop
  with "UNTRUSTED_SENDER — IPC request rejected from an untrusted renderer".
- **Files a website will not serve stay links.** A picture or file that the
  website refuses (for example media in paid articles), that is not found, that
  is a web page instead of a file, or that is over **Maximum file size** no
  longer stops preparation. It stays a link to the original website; the ready
  package lists these files and the reason for each.
- **Packages fit Migration Publisher.** A publication package is never larger
  than 512 MB. If the pictures and files of one content group are larger, the
  package takes as many items as fit and the rest follow in the next package.

## New in beta.8

- **Windows version.** The same app for Windows 10 and 11 (64-bit), as a
  per-user setup or a portable ZIP.
- **Project files folder.** On first start the app asks once where to save your
  project files; keep `Documents/Qortal Migration Studio` (**Use this folder**)
  or choose another one. The publication package for Migration Publisher is
  saved there, one folder per website. **Show publication package** opens the
  folder with the file selected. **Settings & help** shows the folder with
  **Open folder** and **Change folder…**.
- Embeds Generic CMS 0.9.0-beta.8 with the gallery slider.

## New in beta.7

Beta.7 embeds Generic CMS 0.9.0-beta.6: new sites get the WordPress-style
administration and coauthors. The guided workflow is unchanged.

## New in beta.6

Beta.6 keeps everything in beta.5 below and adds:

- **Listing fields in indexes.** Post and page index entries now carry the
  item's own publication/update dates, excerpt and category/tag ids. The
  Generic CMS can then list imported posts with dates and categories and sort
  them correctly. Republish the indexes of an existing site to apply this.
- **Exclude WordPress items (IDs).** Under **Content options and download
  limits**, enter comma-separated numeric post or page IDs (for example a
  members-login page). QMS never requests those items from WordPress and never
  plans or publishes them.
- **Content only.** Tick it to publish content without an application bundle.
  An application already published under the same Qortal name is left as is.
- **Items per publication package** (1–1000, default 15). One package publishes
  its indexes once; use a number at least as large as the selection to publish
  it in one package. **Use less bandwidth** still caps groups at 5.
- **Maximum files per preparation** (default 500) raises or lowers the per-run
  file limit.
- **Safer backup restore.** Restore checks every entry of a backup before it
  writes anything and refuses links, special files and paths that would leave
  the project folder.

## Simple login restored in beta.5

Beta.4 incorrectly required a browser sign-in merely because the page referenced
a CAPTCHA plugin. Beta.5 removes that local blocker and restores the beta.2
normal form flow: select Website account, enter your username and normal password,
then choose Connect and continue (or Test connection in settings). QMS sends the
ordinary WordPress login form and lets the server decide whether it is accepted.
No extra window is opened automatically. Hidden form fields, session cookies,
same-origin redirect protection and WordPress REST nonce support are retained.

All connection forms now offer three explicit methods: public content, normal website
account, and a separately generated WordPress application password. A normal account
password is never sent as an application password. Successful access method selection
is retained without passwords or cookies in the project document. Failed attempts do
not replace a working in-memory/keyring login.

Normal WordPress session login now follows same-origin redirects, retains cookies and
obtains the WordPress REST nonce. Without that nonce WordPress can treat a signed-in
visitor as anonymous. Cross-origin form actions and redirects cannot receive source
credentials. A plugin reference alone never prevents trying an ordinary login.
If the server actually requires a challenge, QMS respects the rejection and does
not solve or bypass it, or repeatedly submit the password.

The optional **Trouble signing in?** section is collapsed by default. Use it only
if the normal connection fails and the website actually needs another check.
Choose **Open WordPress login window**. Sign in directly on the website, choose **Back to QMS after
signing in** from the window menu, and click **Use signed-in session** in QMS. Keep
the login window open until QMS checks the session. The window has an isolated
memory-only browser partition, no Node integration/preload/QMS API, and no wallet
access. The browser session stays in memory and is never written to project files
or the system password store. Close QMS to discard it. If a server refuses the
account's REST access, QMS reports failure; a browser login cannot grant missing
membership/account permissions. Ordinary password logins may optionally use the
system keyring when available.

**Projects / Home** is visible at the top left in every project view. It returns to
the project center, keeps saved setup choices and leaves active preparation running
with a clear notice. Reopen the project to check progress or pause it. The header
shows the actual Desktop version; close the previous QMS process before installing
and starting this package so an already running beta.2 window is not reused.

Previous submitted/ambiguous packages are shown as needing a check, not a new upload.
**Check previous publication** selects the exact blocking handoff and performs
read-only byte verification. It does not export, resubmit, sign or spend QORT.
Keep your original retained package and receipt; import the receipt if available.

Read-only inspection on 2026-11-27 confirmed that the current Corbett Report REST root
returns HTTP 401 for anonymous requests and its /login/ form includes hCaptcha.
No owner credentials were used and no live member login was attempted. The owner's
actual account/CAPTCHA/REST permission test remains pending.

WordPress references: https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/
and https://developer.wordpress.org/reference/functions/wp_ajax_rest_nonce/ .

## Install and keep your current work

Save a project backup in the current app first. Existing project data lives outside
the installation directory and is preserved by upgrade/uninstall.

```bash
sudo apt install ./qortal-migration-studio_0.8.0-beta.15_amd64.deb
qortal-migration-studio
```

This is an unsigned public beta. Verify the supplied
SHA256SUMS. Debian 12/13 and MX Linux remain targets; the exact machine and runtime
coverage is listed in the accompanying validation notes. Native Hub signing and
actual network publication require the owner's own runtime test.

## Project center

- **Active projects** opens your saved work. Each project keeps its immutable site
  identity and cumulative catalog. Cards show saved activity and publication counts.
- **Archive** keeps local data and lets you **Restore to active projects**.
- **Remove from this computer** first moves the local project to **Deleted projects**.
  It is recoverable there with the same identity and history. It frees no disk space
  until **Permanently delete…**, which requires typing the exact project name.
  No project-management action deletes published QDN resources.
- **Restore project backup** verifies the archive. Archived backups become active.
  If that project ID already exists, your current copy is kept; choose another
  workspace to restore the backup without replacing it. A matching name alone never
  reconstructs a missing project identity.

## Continue the same site

Open its original project. **Bring new and changed content** compares WordPress
against saved identities; the first complete check can read supported posts and
pages, later checks start at the last successfully covered checkpoint with overlap.
The content-type selection controls what is prepared; complete source coverage is
kept separate from that publication choice. Missing items are never automatically
withdrawn by this guided check. Use **Add older articles** for a bounded date range.
A repeated recent sample is not a cursor through your whole archive.

On the destination step enter the Qortal name, website title and description, and
optionally a **Category** and up to five **Tags** of 20 characters each. Qortal shows
them in its lists and search. Migration Publisher publishes the website with them in
the same approval, so the CMS ZIP does not need to be published by hand. Change them
later in **Project settings**; they reach Qortal with the next published package.

**Publish as** chooses the address: **WEBSITE** (`qortal://WEBSITE/<name>/`, the default
for new projects) or **APP** (`qortal://APP/<name>/`). Each Qortal name has one of each.
If one is already in use and you want to keep it, choose the other. An existing project
keeps the service it already has; after a change the earlier address stays online.
To install the CMS yourself, choose **Content only** in the content options.

Review articles, notices and required files. QMS checks the publishing address by
itself. It asks for a confirmation only when the package can replace another website,
when another project on this computer uses the address, or when the check failed.
Then **Prepare for Qortal** downloads/verifies media and creates the ZIP. Start with
a sample or bounded dates. Full archive is explicit and bounded at 50,000 items;
updates can inspect a full supported source archive on their first check. The engine
refuses incomplete inventories rather than calling them complete.

Use **Pause safely**, **Continue saved work**, or **Cancel this operation**.
Cancellation keeps completed local files and previous publications. Each large
selection is split into groups. After independently verifying one group, click
Continue when ready for the next; it no longer starts downloading another group
without your action.

Publish the ZIP with the existing Migration Publisher in Hub, approve fees there,
export its confirmation JSON, and select it in QMS. Independent byte verification
is required before QMS calls the package published. Partial/unknown publication is
checked again; it is never blindly resubmitted. When everything is verified, QMS
shows the website's Qortal address. Choose **Copy website address** and paste it
into the address bar of Qortal Hub.

## Independent projects and publishing addresses

You may create another project with a different local label from the same WordPress
website. QMS offers the original project first; check **Create an independent project
with its own catalog** if you mean a separate site.

Separate projects have separate content identities but a Qortal name has one public
APP/default and one WEBSITE/default. A second project at the same name/service may
replace the application and switch its catalog. The address check shows local
matches and reads the configured node. An address is called free only when a
synchronized node knows the name and lists no application there; an unavailable or
unclear answer is shown as unknown. A confirmation is remembered until the name, the
service or what is published there changes.
Choose another name/service, content-only output, continue the original project, or
explicitly confirm the intended replacement. Hub still controls actual publication.

## Settings and a wrong name in an unsubmitted package

**Project settings** separates the local project label, website title/description,
WordPress username/application password, Qortal publishing name and website service.
Local rename does not change identities. Website changes are included in a later
package; local Save does not modify QDN. Changing an established publishing name uses
an explicit migration preview. Old verification stays with the original destination;
a new destination requires new preparation/publication. Source URLs with imported
identities cannot silently be reassigned to another WordPress website.

Finish or reconcile a pending package before changing website settings. If you have
**never submitted that package in Hub**, expand the corresponding section below the
ready package, explicitly confirm that fact and **Set aside unsubmitted package**.
The original package/history stays retained, its export is blocked, and you may
correct the destination and prepare a fresh package. A package with recorded
submission/verification evidence cannot use this route. If uncertain, check QDN first.

## Recovery, conflicts and disk space

**Project tools** keeps technical details inside the same project. **Changes & conflicts**
shows WordPress/QDN differences and decisions. **Recovery & storage** resumes safe
checkpoints, reconciles unknown submissions and previews file cleanup. File cleanup
is different from removing a project: quarantine has its own restore window; purge
is separate. **History** and **Publication details** preserve the detailed evidence.
Required new media is prepared before a technical-view handoff too.

WordPress login can be re-entered and tested in Project settings. Passwords remain
session-only unless remembering in the available system password store is chosen.
No wallet seed, private key or wallet password is requested by QMS.

## Validation and owner follow-up

Automated acceptance uses the packaged Electron app, real preload/IPC/engine, local
WordPress and read-only QDN fixtures. It exercises initial import, old date-range
content, modified content, exact ZIP/receipt verification, cumulative identities,
rename/archive/trash restoration and the independent-project collision flow.
No QORT is spent. Source-level regression tests cover multi-day update gaps,
reserved items, backup relocation, target correction, stale-plan rejection and safe
lifecycle paths. The handoff protocol and Publisher/CMS source remain unchanged.

The owner completed runtime acceptance on 2026-11-28. Use a backed-up copy of an
existing Guided/Advanced project when upgrading. Owner
acceptance passed on 2026-11-28; see evidence/DESKTOP-BETA.5-ACCEPTANCE.json. Retain the matching
base-commit/source mapping and artifact checksum retained with the release.
