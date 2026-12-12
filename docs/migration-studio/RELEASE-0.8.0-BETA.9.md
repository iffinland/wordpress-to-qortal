# Qortal Migration Studio 0.8.0-beta.9 — Desktop beta.10 with podcast audio and patient downloads

<!-- qms-release-version: 0.8.0-beta.9 -->

Bundle release **v0.8.0-beta.9** adds podcast audio to the import and handles
websites that limit downloads. It puts all current downloads in one GitHub
prerelease:

| Component | Version | File | Status in this release |
| --- | --- | --- | --- |
| Qortal Migration Studio (Linux .deb) | **0.8.0-beta.10** | `qortal-migration-studio_0.8.0-beta.10_amd64.deb` | New, built from clean source |
| Qortal Migration Studio (Windows setup) | **0.8.0-beta.10** | `qortal-migration-studio-0.8.0-beta.10-setup-x64.exe` | New, built and tested on Windows; **not code-signed** |
| Qortal Migration Studio (Windows portable ZIP) | **0.8.0-beta.10** | `qortal-migration-studio-0.8.0-beta.10-win-x64.zip` | New, same app as the setup, no installation; **not code-signed** |
| Migration Publisher (Q-App ZIP) | **0.8.0-beta.3** | `qortal-migration-publisher-v0.8.0-beta.3.zip` | Unchanged; the published, runtime-accepted bytes are reused (SHA-256 `2f81bcfb4d7f9aa0843db567170d6658914de99652bc42c0c8fe70c4b96995d6`) |
| Generic CMS (Q-App ZIP) | **0.9.0-beta.8** | `qortal-migration-generic-cms-v0.9.0-beta.8.zip` | Unchanged; the bytes published in `v0.8.0-beta.7` are reused |

All packages are **unsigned** beta builds. The project will not buy a
code-signing certificate, so Windows SmartScreen warns on first start of the
Windows files: check the SHA-256 first, then choose **More info → Run anyway**.
See [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md).

## Desktop 0.8.0-beta.10

- **Podcast audio is imported with its post.** Podcast plugins print the player
  around the post, so the audio was missing from the import. Desktop now reads
  the audio file from the website's RSS feed and places a player and a download
  link at the top of the post. Only audio files are added, not video files from
  the feed. If the audio is on another address, for example `www.` instead of
  the plain domain, keep **Also copy media hosted on other websites** selected.
  **Maximum file size** applies to audio files too. To add audio to posts that
  you imported earlier, select and prepare those posts again.
- **Desktop waits for websites that limit downloads.** A website that answers
  with HTTP 429 no longer stops preparation after half a second. Desktop waits
  as long as the website asks, or in growing steps from 10 seconds, shows which
  website it is waiting for, and sends that website one request at a time. If
  the source website still limits after five waits, or asks for more than five
  minutes, preparation pauses and the message tells you how long to wait before
  **Continue saved work**; files already downloaded are kept. Files from another
  website that keeps limiting stay links to the original.
- Still embeds Generic CMS 0.9.0-beta.8.

## Generic CMS 0.9.0-beta.8 and Migration Publisher 0.8.0-beta.3

Unchanged. See the [0.8.0-beta.7 notes](RELEASE-0.8.0-BETA.7.md) and the
[Publisher 0.8.0-beta.3 notes](RELEASE-PUBLISHER-0.8.0-BETA.3.md).

## Install or upgrade

Close the old QMS first. Existing local projects are preserved; keep a
project backup before upgrading a beta.

Linux:

```bash
sha256sum -c SHA256SUMS --ignore-missing
sudo apt install ./qortal-migration-studio_0.8.0-beta.10_amd64.deb
```

Windows (PowerShell), then run the setup or unpack the ZIP:

```powershell
Get-FileHash .\qortal-migration-studio-0.8.0-beta.10-setup-x64.exe -Algorithm SHA256
```

Compare the result with `SHA256SUMS`. No Node.js, npm, Git or compiler is
needed on the target computer.

Downloading a Publisher or CMS ZIP does not publish it. Deployment and fees
need wallet approval in Qortal Hub.

## Verification

The release workflow built the Windows files on a Windows runner and ran the
Desktop tests, the engine tests used by the desktop app and a packaged smoke
test with a real request from the app window there; the release stops if any
of them fails. It built the DEB from the tagged commit, reused the Publisher
and CMS ZIPs only after checking them against the published checksums, and ran
the engine and Desktop suites, the packaged guided, functional, bounded-scan
and handoff acceptance, the security gate, clean-checkout reproducibility, the
release artifact gate, SBOM and provenance generation. It then downloaded
every public asset again and checked its size and SHA-256.
