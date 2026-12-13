# Qortal Migration Studio 0.8.0-beta.13 — website title, category and tags

<!-- qms-release-version: 0.8.0-beta.13 -->

Bundle release **v0.8.0-beta.13** fixes how Migration Publisher publishes the
website itself. Update Desktop and Publisher together. Generic CMS is unchanged.
All current downloads are in one GitHub prerelease:

| Component | Version | File | Status in this release |
| --- | --- | --- | --- |
| Qortal Migration Studio (Linux .deb) | **0.8.0-beta.14** | `qortal-migration-studio_0.8.0-beta.14_amd64.deb` | New, built from clean source |
| Qortal Migration Studio (Linux AppImage) | **0.8.0-beta.14** | `qortal-migration-studio-0.8.0-beta.14-x86_64.AppImage` | New, the same application as the .deb in one file |
| Qortal Migration Studio (Windows setup) | **0.8.0-beta.14** | `qortal-migration-studio-0.8.0-beta.14-setup-x64.exe` | New, built and tested on Windows; **not code-signed** |
| Qortal Migration Studio (Windows portable ZIP) | **0.8.0-beta.14** | `qortal-migration-studio-0.8.0-beta.14-win-x64.zip` | New, same app as the setup, no installation; **not code-signed** |
| Qortal Migration Studio (macOS DMG) | **0.8.0-beta.14** | `qortal-migration-studio-0.8.0-beta.14-mac-arm64.dmg` | New; Apple Silicon only; **not notarized by Apple** |
| Qortal Migration Studio (macOS ZIP) | **0.8.0-beta.14** | `qortal-migration-studio-0.8.0-beta.14-mac-arm64.zip` | New, same app as the DMG; **not notarized by Apple** |
| Migration Publisher (Q-App ZIP) | **0.8.0-beta.5** | `qortal-migration-publisher-v0.8.0-beta.5.zip` | New, built from clean source |
| Generic CMS (Q-App ZIP) | **0.9.0-beta.9** | `qortal-migration-generic-cms-v0.9.0-beta.9.zip` | Unchanged |

All packages are **unsigned** beta builds. The project will not buy a
code-signing certificate, so Windows SmartScreen warns on first start of the
Windows files: check the SHA-256 first, then choose **More info → Run anyway**.
See [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md). macOS blocks the first start: try
to open the app once, then choose **System Settings → Privacy & Security → Open
Anyway**. See [INSTALL-MACOS.md](INSTALL-MACOS.md).

## Desktop 0.8.0-beta.14

- **Category and tags.** Desktop asks for them next to the title and description, and the website is listed in Qortal with all four.
- **Publish as.** Choose WEBSITE or APP before preparation, for example when the other address of your Qortal name is already in use. New projects start with WEBSITE; existing projects keep their address.
- **Website address.** A **Copy website address** button replaces "Open website", which opened a web browser instead of Qortal Hub. Paste the address into Hub.
- **Publishing address check** suggests the other address when one is in use, and treats a deleted one as free.
- **Fixed:** the copy button in the Updates window works.
- **Fixed:** continuing a paused selection that was already complete no longer asks the WordPress site for one more page.

## Migration Publisher 0.8.0-beta.5

- **Fixed:** the website was listed as `default.zip`, without a category. It now has its own title, description, category and tags. For packages from an older Desktop, the title and description come from the website itself.
- **Fixed:** when something else was already published at the website's address, Publisher stopped with "Could not verify QDN". It now asks for your permission to replace it.

**A website already listed as `default.zip`:** set the category and tags in
Desktop. They reach Qortal with the next package that you publish.

## What was tested

The project owner published a WordPress website with this Desktop and Publisher
in Qortal Hub on Linux. The website opens, and its title, description, category
and tags were read back from Qortal.

**Not tested yet:** nobody has reported a whole migration on their own Mac with
the macOS app. Please report any problems.

## Install or upgrade

Close the old QMS first. Existing local projects are preserved; keep a
project backup before upgrading a beta.

Linux:

```bash
sha256sum -c SHA256SUMS --ignore-missing
sudo apt install ./qortal-migration-studio_0.8.0-beta.14_amd64.deb
```

Fedora, openSUSE, Arch Linux and similar (see [INSTALL-LINUX.md](INSTALL-LINUX.md)):

```bash
sha256sum -c SHA256SUMS --ignore-missing
chmod +x qortal-migration-studio-0.8.0-beta.14-x86_64.AppImage
./qortal-migration-studio-0.8.0-beta.14-x86_64.AppImage
```

Windows (PowerShell), then run the setup or unpack the ZIP:

```powershell
Get-FileHash .\qortal-migration-studio-0.8.0-beta.14-setup-x64.exe -Algorithm SHA256
```

macOS (Terminal), then open the DMG and drag the app to Applications:

```bash
shasum -a 256 ~/Downloads/qortal-migration-studio-0.8.0-beta.14-mac-arm64.dmg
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
