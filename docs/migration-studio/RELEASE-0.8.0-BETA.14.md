# Qortal Migration Studio 0.8.0-beta.14 — packages in every time zone

<!-- qms-release-version: 0.8.0-beta.14 -->

Bundle release **v0.8.0-beta.14** fixes one error in Desktop that stopped
everyone whose computer is set to a time zone in the Americas. Migration
Publisher and Generic CMS are unchanged. All current downloads are in one GitHub
prerelease:

| Component | Version | File | Status in this release |
| --- | --- | --- | --- |
| Qortal Migration Studio (Linux .deb) | **0.8.0-beta.15** | `qortal-migration-studio_0.8.0-beta.15_amd64.deb` | New, built from clean source |
| Qortal Migration Studio (Linux AppImage) | **0.8.0-beta.15** | `qortal-migration-studio-0.8.0-beta.15-x86_64.AppImage` | New, the same application as the .deb in one file |
| Qortal Migration Studio (Windows setup) | **0.8.0-beta.15** | `qortal-migration-studio-0.8.0-beta.15-setup-x64.exe` | New, built and tested on Windows; **not code-signed** |
| Qortal Migration Studio (Windows portable ZIP) | **0.8.0-beta.15** | `qortal-migration-studio-0.8.0-beta.15-win-x64.zip` | New, same app as the setup, no installation; **not code-signed** |
| Qortal Migration Studio (macOS DMG) | **0.8.0-beta.15** | `qortal-migration-studio-0.8.0-beta.15-mac-arm64.dmg` | New; Apple Silicon only; **not notarized by Apple** |
| Qortal Migration Studio (macOS ZIP) | **0.8.0-beta.15** | `qortal-migration-studio-0.8.0-beta.15-mac-arm64.zip` | New, same app as the DMG; **not notarized by Apple** |
| Migration Publisher (Q-App ZIP) | **0.8.0-beta.5** | `qortal-migration-publisher-v0.8.0-beta.5.zip` | Unchanged |
| Generic CMS (Q-App ZIP) | **0.9.0-beta.9** | `qortal-migration-generic-cms-v0.9.0-beta.9.zip` | Unchanged |

All packages are **unsigned** beta builds. The project will not buy a
code-signing certificate, so Windows SmartScreen warns on first start of the
Windows files: check the SHA-256 first, then choose **More info → Run anyway**.
See [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md). macOS blocks the first start: try
to open the app once, then choose **System Settings → Privacy & Security → Open
Anyway**. See [INSTALL-MACOS.md](INSTALL-MACOS.md).

## Desktop 0.8.0-beta.15

- **Fixed:** on computers set to a time zone in the Americas, preparation always stopped with "date not in range 1980-2099", whatever content was selected. Packages can now be made in every time zone.

**If you saw this error:** nothing in your project is damaged. Install this
version, open your website and choose **Continue saved work**, or check your
selection again.

What the previous release brought is in its [release notes](RELEASE-0.8.0-BETA.13.md).

## What was tested

The error was repeated with the previous version in New York time. In this
version the same guided path, from the WordPress address to the verified website,
passes in that time zone, and the release workflow now runs the package tests in
a time zone of the Americas as well.

**Not tested yet:** nobody has reported a whole migration on their own Mac with
the macOS app. Please report any problems.

## Install or upgrade

Close the old QMS first. Existing local projects are preserved; keep a
project backup before upgrading a beta.

Linux:

```bash
sha256sum -c SHA256SUMS --ignore-missing
sudo apt install ./qortal-migration-studio_0.8.0-beta.15_amd64.deb
```

Fedora, openSUSE, Arch Linux and similar (see [INSTALL-LINUX.md](INSTALL-LINUX.md)):

```bash
sha256sum -c SHA256SUMS --ignore-missing
chmod +x qortal-migration-studio-0.8.0-beta.15-x86_64.AppImage
./qortal-migration-studio-0.8.0-beta.15-x86_64.AppImage
```

Windows (PowerShell), then run the setup or unpack the ZIP:

```powershell
Get-FileHash .\qortal-migration-studio-0.8.0-beta.15-setup-x64.exe -Algorithm SHA256
```

macOS (Terminal), then open the DMG and drag the app to Applications:

```bash
shasum -a 256 ~/Downloads/qortal-migration-studio-0.8.0-beta.15-mac-arm64.dmg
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
