# Qortal Migration Studio 0.8.0-beta.10 — Desktop beta.11 as an AppImage for more Linux systems

<!-- qms-release-version: 0.8.0-beta.10 -->

Bundle release **v0.8.0-beta.10** adds an AppImage for Linux systems without
.deb packages. It puts all current downloads in one GitHub prerelease:

| Component | Version | File | Status in this release |
| --- | --- | --- | --- |
| Qortal Migration Studio (Linux .deb) | **0.8.0-beta.11** | `qortal-migration-studio_0.8.0-beta.11_amd64.deb` | New, built from clean source |
| Qortal Migration Studio (Linux AppImage) | **0.8.0-beta.11** | `qortal-migration-studio-0.8.0-beta.11-x86_64.AppImage` | New, the same application as the .deb in one file |
| Qortal Migration Studio (Windows setup) | **0.8.0-beta.11** | `qortal-migration-studio-0.8.0-beta.11-setup-x64.exe` | New, built and tested on Windows; **not code-signed** |
| Qortal Migration Studio (Windows portable ZIP) | **0.8.0-beta.11** | `qortal-migration-studio-0.8.0-beta.11-win-x64.zip` | New, same app as the setup, no installation; **not code-signed** |
| Migration Publisher (Q-App ZIP) | **0.8.0-beta.3** | `qortal-migration-publisher-v0.8.0-beta.3.zip` | Unchanged; the published, runtime-accepted bytes are reused (SHA-256 `2f81bcfb4d7f9aa0843db567170d6658914de99652bc42c0c8fe70c4b96995d6`) |
| Generic CMS (Q-App ZIP) | **0.9.0-beta.8** | `qortal-migration-generic-cms-v0.9.0-beta.8.zip` | Unchanged; the bytes published in `v0.8.0-beta.7` are reused |

All packages are **unsigned** beta builds. The project will not buy a
code-signing certificate, so Windows SmartScreen warns on first start of the
Windows files: check the SHA-256 first, then choose **More info → Run anyway**.
See [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md).

## Desktop 0.8.0-beta.11

- **AppImage for Linux.** Until now the Linux app was only a .deb package. The
  AppImage is one file that runs without installation on Fedora, openSUSE, Arch
  Linux, Manjaro and similar 64-bit systems. It does not need the old libfuse2
  library. On Debian, Ubuntu and Linux Mint the .deb is still the better choice.
- **The sandbox stays on.** Some systems, for example Ubuntu 23.10 and newer,
  block the security sandbox in an AppImage. The app then explains this and
  points to the .deb; it never starts without its sandbox.
- **Updates.** The update window sends AppImage users to the release page.
- No other changes in the app. Still embeds Generic CMS 0.9.0-beta.8.

The release candidate passed the owner's runtime test on Debian 13. On Fedora
43, openSUSE Tumbleweed and Arch Linux only the start was tested, in containers.

## Generic CMS 0.9.0-beta.8 and Migration Publisher 0.8.0-beta.3

Unchanged. See the [0.8.0-beta.7 notes](RELEASE-0.8.0-BETA.7.md) and the
[Publisher 0.8.0-beta.3 notes](RELEASE-PUBLISHER-0.8.0-BETA.3.md).

## Install or upgrade

Close the old QMS first. Existing local projects are preserved; keep a
project backup before upgrading a beta.

Linux:

```bash
sha256sum -c SHA256SUMS --ignore-missing
sudo apt install ./qortal-migration-studio_0.8.0-beta.11_amd64.deb
```

Fedora, openSUSE, Arch Linux and similar (see [INSTALL-LINUX.md](INSTALL-LINUX.md)):

```bash
sha256sum -c SHA256SUMS --ignore-missing
chmod +x qortal-migration-studio-0.8.0-beta.11-x86_64.AppImage
./qortal-migration-studio-0.8.0-beta.11-x86_64.AppImage
```

Windows (PowerShell), then run the setup or unpack the ZIP:

```powershell
Get-FileHash .\qortal-migration-studio-0.8.0-beta.11-setup-x64.exe -Algorithm SHA256
```

Compare the result with `SHA256SUMS`. No Node.js, npm, Git or compiler is
needed on the target computer.

Downloading a Publisher or CMS ZIP does not publish it. Deployment and fees
need wallet approval in Qortal Hub.

## Verification

The release workflow built the Windows files on a Windows runner and ran the
Desktop tests, the engine tests used by the desktop app and a packaged smoke
test with a real request from the app window there; the release stops if any
of them fails. It built the DEB from the tagged
commit, packed the same application as an AppImage and started it, reused the Publisher
and CMS ZIPs only after checking them against the published checksums, and ran
the engine and Desktop suites, the packaged guided, functional, bounded-scan
and handoff acceptance, the security gate, clean-checkout reproducibility, the
release artifact gate, SBOM and provenance generation. It then downloaded
every public asset again and checked its size and SHA-256.
