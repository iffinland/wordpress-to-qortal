# Qortal Migration Studio 0.8.0-beta.8 — Desktop beta.9 fixes for Windows, media and package size

<!-- qms-release-version: 0.8.0-beta.8 -->

Bundle release **v0.8.0-beta.8** fixes three problems found in owner runtime
tests of Desktop 0.8.0-beta.8. It puts all current downloads in one GitHub
prerelease:

| Component | Version | File | Status in this release |
| --- | --- | --- | --- |
| Qortal Migration Studio (Linux .deb) | **0.8.0-beta.9** | `qortal-migration-studio_0.8.0-beta.9_amd64.deb` | New, built from clean source |
| Qortal Migration Studio (Windows setup) | **0.8.0-beta.9** | `qortal-migration-studio-0.8.0-beta.9-setup-x64.exe` | New, built and tested on Windows; **not code-signed** |
| Qortal Migration Studio (Windows portable ZIP) | **0.8.0-beta.9** | `qortal-migration-studio-0.8.0-beta.9-win-x64.zip` | New, same app as the setup, no installation; **not code-signed** |
| Migration Publisher (Q-App ZIP) | **0.8.0-beta.3** | `qortal-migration-publisher-v0.8.0-beta.3.zip` | Unchanged; the published, runtime-accepted bytes are reused (SHA-256 `2f81bcfb4d7f9aa0843db567170d6658914de99652bc42c0c8fe70c4b96995d6`) |
| Generic CMS (Q-App ZIP) | **0.9.0-beta.8** | `qortal-migration-generic-cms-v0.9.0-beta.8.zip` | Unchanged; the bytes published in `v0.8.0-beta.7` are reused |

All packages are **unsigned** beta builds. The project will not buy a
code-signing certificate, so Windows SmartScreen warns on first start of the
Windows files: check the SHA-256 first, then choose **More info → Run anyway**.
See [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md).

## Desktop 0.8.0-beta.9

- **Windows: no more "UNTRUSTED_SENDER".** Desktop 0.8.0-beta.8 on Windows
  (installed and portable) rejected every request from its own window with
  "UNTRUSTED_SENDER — IPC request rejected from an untrusted renderer". The
  check that only the app's own window may talk to the app read the Windows
  file address (`file:///C:/…`) as a Linux path. It now reads it as a Windows
  path. The packaged smoke test on the Windows runner now makes one real
  request from the window, so this cannot pass unnoticed again.
- **Pictures and files a website will not serve stay links.** A file that the
  website refuses (HTTP 401/403/451, for example media in paid articles or
  hotlink-protected files), a file that is not found (404/410), an address
  that returns a web page instead of a file, and a file over **Maximum file
  size** no longer stop preparation. The file stays a link to the original
  website and the rest of the content is packaged. The ready package lists
  these files and the reason for each. A refused file is not retried.
  Temporary errors (server errors, rate limits, network failures) still pause
  with **Continue saved work**.
- **Packages fit Migration Publisher (512 MB).** When the pictures and files of
  a content group would make the package larger than Migration Publisher
  opens, the package takes as many items as fit, and the rest follow in the
  next package after the first is verified. If one item alone is larger,
  preparation stops and asks you to lower **Maximum file size** or exclude
  that item.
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
sudo apt install ./qortal-migration-studio_0.8.0-beta.9_amd64.deb
```

Windows (PowerShell), then run the setup or unpack the ZIP:

```powershell
Get-FileHash .\qortal-migration-studio-0.8.0-beta.9-setup-x64.exe -Algorithm SHA256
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
