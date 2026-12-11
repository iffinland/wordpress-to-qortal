# Qortal Migration Studio 0.8.0-beta.7 — Desktop beta.8 for Linux and Windows, CMS beta.8

<!-- qms-release-version: 0.8.0-beta.7 -->

Bundle release **v0.8.0-beta.7** is the first release with a **Windows** version
of the Desktop app. It puts all current downloads in one GitHub prerelease:

| Component | Version | File | Status in this release |
| --- | --- | --- | --- |
| Qortal Migration Studio (Linux .deb) | **0.8.0-beta.8** | `qortal-migration-studio_0.8.0-beta.8_amd64.deb` | New, built from clean source |
| Qortal Migration Studio (Windows setup) | **0.8.0-beta.8** | `qortal-migration-studio-0.8.0-beta.8-setup-x64.exe` | New, built and tested on Windows; **not code-signed** |
| Qortal Migration Studio (Windows portable ZIP) | **0.8.0-beta.8** | `qortal-migration-studio-0.8.0-beta.8-win-x64.zip` | New, same app as the setup, no installation; **not code-signed** |
| Migration Publisher (Q-App ZIP) | **0.8.0-beta.3** | `qortal-migration-publisher-v0.8.0-beta.3.zip` | Unchanged since `publisher-v0.8.0-beta.3`; the published, runtime-accepted bytes are reused (SHA-256 `2f81bcfb4d7f9aa0843db567170d6658914de99652bc42c0c8fe70c4b96995d6`), and this source rebuilds them byte for byte |
| Generic CMS (Q-App ZIP) | **0.9.0-beta.8** | `qortal-migration-generic-cms-v0.9.0-beta.8.zip` | New: gallery slider for visitors |

All packages are **unsigned** beta builds. The project will not buy a
code-signing certificate, so Windows SmartScreen warns on first start of the
Windows files: check the SHA-256 first, then choose **More info → Run anyway**.
See [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md).

## Desktop 0.8.0-beta.8

- **Windows x64.** An unsigned per-user setup (`-setup-x64.exe`, no
  administrator rights) and a portable ZIP. WordPress credentials you choose to
  remember are encrypted with Windows DPAPI for your Windows user. Internal app
  data is in `%LOCALAPPDATA%\qortal-migration-studio`. The update check uses
  the `win-x64` record of the update registry.
- **Project files folder.** The publication package for Migration Publisher
  and support files are saved in a visible folder, by default
  `Documents/Qortal Migration Studio`, one folder per website. The app asks
  once on first start (**Use this folder** or **Choose another folder…**);
  **Settings & help** shows the folder with **Open folder** and
  **Change folder…**. **Show publication package** opens the folder with the
  file selected. Internal project data stays in the app's workspace; packages
  made earlier stay where they were.
- **Embedded Generic CMS 0.9.0-beta.8**, so new sites get the gallery slider.

## Generic CMS 0.9.0-beta.8

- **Gallery slider for visitors.** A gallery opens as a large image with
  **Previous** and **Next** buttons, a counter, the caption and a thumbnail
  strip. Keyboard arrows and swipe change the image. A button opens the image
  full screen.
- **Gallery list.** Galleries opened from the navigation show a preview image,
  the gallery name and the number of images.
- This CMS version was released without a separate owner runtime test, at the
  owner's request. Its automated tests and build passed.

## Migration Publisher 0.8.0-beta.3

Unchanged. See the [Publisher 0.8.0-beta.3 notes](RELEASE-PUBLISHER-0.8.0-BETA.3.md).

## Install or upgrade

Close the old QMS first. Existing local projects are preserved; keep a
project backup before upgrading a beta.

Linux:

```bash
sha256sum -c SHA256SUMS --ignore-missing
sudo apt install ./qortal-migration-studio_0.8.0-beta.8_amd64.deb
```

Windows (PowerShell), then run the setup or unpack the ZIP:

```powershell
Get-FileHash .\qortal-migration-studio-0.8.0-beta.8-setup-x64.exe -Algorithm SHA256
```

Compare the result with `SHA256SUMS`. No Node.js, npm, Git or compiler is
needed on the target computer.

Downloading a Publisher or CMS ZIP does not publish it. Deployment and fees
need wallet approval in Qortal Hub. To update an existing site's CMS, keep its
`qms-cms-config.json` in the new bundle.

## Verification

The release workflow built the Windows files on a Windows runner and ran the
Desktop tests, the engine tests used by the desktop app and a packaged smoke
test there; the release stops if any of them fails. It built the DEB from the
tagged commit, reused the Publisher ZIP only after the source rebuilt it byte
for byte, and ran the engine and Desktop suites, the packaged guided,
functional, bounded-scan and handoff acceptance, the security gate, clean-checkout
reproducibility, the release artifact gate, SBOM and provenance generation. It
then downloaded every public asset again and checked its size and SHA-256.
