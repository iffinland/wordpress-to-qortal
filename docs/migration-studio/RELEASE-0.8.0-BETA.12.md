# Qortal Migration Studio 0.8.0-beta.12 — new website CMS, Desktop beta.13

<!-- qms-release-version: 0.8.0-beta.12 -->

Bundle release **v0.8.0-beta.12** is a large update of the Generic CMS, the
website that visitors see and that the owner writes in. Desktop and Migration
Publisher also have new versions. All current downloads are in one GitHub
prerelease:

| Component | Version | File | Status in this release |
| --- | --- | --- | --- |
| Qortal Migration Studio (Linux .deb) | **0.8.0-beta.13** | `qortal-migration-studio_0.8.0-beta.13_amd64.deb` | New, built from clean source |
| Qortal Migration Studio (Linux AppImage) | **0.8.0-beta.13** | `qortal-migration-studio-0.8.0-beta.13-x86_64.AppImage` | New, the same application as the .deb in one file |
| Qortal Migration Studio (Windows setup) | **0.8.0-beta.13** | `qortal-migration-studio-0.8.0-beta.13-setup-x64.exe` | New, built and tested on Windows; **not code-signed** |
| Qortal Migration Studio (Windows portable ZIP) | **0.8.0-beta.13** | `qortal-migration-studio-0.8.0-beta.13-win-x64.zip` | New, same app as the setup, no installation; **not code-signed** |
| Qortal Migration Studio (macOS DMG) | **0.8.0-beta.13** | `qortal-migration-studio-0.8.0-beta.13-mac-arm64.dmg` | New; Apple Silicon only; **not notarized by Apple** |
| Qortal Migration Studio (macOS ZIP) | **0.8.0-beta.13** | `qortal-migration-studio-0.8.0-beta.13-mac-arm64.zip` | New, same app as the DMG; **not notarized by Apple** |
| Migration Publisher (Q-App ZIP) | **0.8.0-beta.4** | `qortal-migration-publisher-v0.8.0-beta.4.zip` | New, built from clean source |
| Generic CMS (Q-App ZIP) | **0.9.0-beta.9** | `qortal-migration-generic-cms-v0.9.0-beta.9.zip` | New, built from clean source |

All packages are **unsigned** beta builds. The project will not buy a
code-signing certificate, so Windows SmartScreen warns on first start of the
Windows files: check the SHA-256 first, then choose **More info → Run anyway**.
See [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md). macOS blocks the first start: try
to open the app once, then choose **System Settings → Privacy & Security → Open
Anyway**. See [INSTALL-MACOS.md](INSTALL-MACOS.md).

## Generic CMS 0.9.0-beta.9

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

The [Generic CMS manual](GENERIC-CMS-USER-MANUAL.md) describes each of these.

**Update an existing website:** publish the new CMS ZIP under the same Qortal
name, service and identifier as before. Posts, pages and settings stay as they
are. If your site has its own `qms-cms-config.json`, keep it in the new ZIP.

## Desktop 0.8.0-beta.13

- **Publishing address.** Desktop checks the address by itself before preparation. It asks for a confirmation only when the package can replace another website or application, when another local project uses the address, or when the node cannot tell.
- **Updates** are read from the Qortal name `QortalMigrationStudio`.
- Embeds Generic CMS 0.9.0-beta.9.

## Migration Publisher 0.8.0-beta.4

- Update notices are read from the Qortal name `QortalMigrationStudio`. Publishing is unchanged.

## Update notices from a new name

Update notices came from a test name until now. From this release on they come
from the Qortal name `QortalMigrationStudio`. This release is announced under
both names, so older versions also learn about it. Later releases are announced
only under the new name: update all the apps that you use.

## What was tested

The project owner used the new CMS in Qortal Hub on Linux: publishing and
editing posts, large files, videos, sharing to Q-Tube, Quitter and SubWire,
publishing progress, Share buttons and videos in chat. The Publisher has only the
change named above and was not tested separately in Hub.

**Not tested yet:** nobody has reported a whole migration on their own Mac with
the macOS app. Please report any problems.

## Install or upgrade

Close the old QMS first. Existing local projects are preserved; keep a
project backup before upgrading a beta.

Linux:

```bash
sha256sum -c SHA256SUMS --ignore-missing
sudo apt install ./qortal-migration-studio_0.8.0-beta.13_amd64.deb
```

Fedora, openSUSE, Arch Linux and similar (see [INSTALL-LINUX.md](INSTALL-LINUX.md)):

```bash
sha256sum -c SHA256SUMS --ignore-missing
chmod +x qortal-migration-studio-0.8.0-beta.13-x86_64.AppImage
./qortal-migration-studio-0.8.0-beta.13-x86_64.AppImage
```

Windows (PowerShell), then run the setup or unpack the ZIP:

```powershell
Get-FileHash .\qortal-migration-studio-0.8.0-beta.13-setup-x64.exe -Algorithm SHA256
```

macOS (Terminal), then open the DMG and drag the app to Applications:

```bash
shasum -a 256 ~/Downloads/qortal-migration-studio-0.8.0-beta.13-mac-arm64.dmg
```

Compare the result with `SHA256SUMS`. No Node.js, npm, Git or compiler is
needed on the target computer.

Downloading a Publisher or CMS ZIP does not publish it. Deployment and fees
need wallet approval in Qortal Hub.

## Verification

The release workflow built the Windows files on a Windows runner and the macOS
files on a Mac runner. On each it ran the Desktop tests, the engine tests used by
the desktop app and a packaged smoke test with a real request from the app window; the release stops if any
of them fails. It built the DEB from the tagged
commit, packed the same application as an AppImage and started it, built the Publisher and
CMS ZIPs twice from that commit with identical bytes, and ran
the engine and Desktop suites, the packaged guided, functional, bounded-scan
and handoff acceptance, the security gate, clean-checkout reproducibility, the
release artifact gate, SBOM and provenance generation. It then downloaded
every public asset again and checked its size and SHA-256.
