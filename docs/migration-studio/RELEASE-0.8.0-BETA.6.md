# Qortal Migration Studio 0.8.0-beta.6 — Desktop beta.7, Publisher beta.3 and CMS beta.6

<!-- qms-release-version: 0.8.0-beta.6 -->

Bundle release **v0.8.0-beta.6** puts the three current downloads in one
GitHub prerelease:

| Component | Version | File | Status in this release |
| --- | --- | --- | --- |
| Qortal Migration Studio (Linux .deb) | **0.8.0-beta.7** | `qortal-migration-studio_0.8.0-beta.7_amd64.deb` | New, built from clean source |
| Migration Publisher (Q-App ZIP) | **0.8.0-beta.3** | `qortal-migration-publisher-v0.8.0-beta.3.zip` | Unchanged since `publisher-v0.8.0-beta.3`; the published, runtime-accepted bytes are reused (SHA-256 `2f81bcfb4d7f9aa0843db567170d6658914de99652bc42c0c8fe70c4b96995d6`), and this source rebuilds them byte for byte |
| Generic CMS (Q-App ZIP) | **0.9.0-beta.6** | `qortal-migration-generic-cms-v0.9.0-beta.6.zip` | Unchanged since `cms-v0.9.0-beta.6`; the published, runtime-accepted bytes are reused (SHA-256 `2d3b1fe1137bbd82deac699484aed58aa599fb013779dcd190709eb75d4c3818`), and this source rebuilds them byte for byte |

The packages are **unsigned** beta builds. The DEB is amd64 only.

All three components are in one release with a `v` tag, so the shared QDN
update registry can announce them together.

## Desktop 0.8.0-beta.7

- **Embedded Generic CMS 0.9.0-beta.6.** New sites prepared by Desktop get the
  WordPress-style administration (edit and delete for every post, page, term,
  media file and gallery) and the coauthor system.
- No other Desktop or engine change since 0.8.0-beta.6.

## Migration Publisher 0.8.0-beta.3

One approval in Qortal Hub publishes the whole site, in dependency order.
One QDN search replaces the per-item check before upload, and confirmation
runs in the background without pauses. See the
[Publisher 0.8.0-beta.3 notes](RELEASE-PUBLISHER-0.8.0-BETA.3.md).

## Generic CMS 0.9.0-beta.6

WordPress-style administration in its own full-screen workspace, with edit and
delete for every term, media file and gallery, and coauthors who publish with
their own Qortal names. See the
[CMS 0.9.0-beta.6 notes](RELEASE-CMS-0.9.0-BETA.6.md).

## Install or upgrade

Close the old QMS first. Existing local projects are preserved; keep a
project backup before upgrading a beta.

```bash
sha256sum -c SHA256SUMS --ignore-missing
sudo apt install ./qortal-migration-studio_0.8.0-beta.7_amd64.deb
```

No Node.js, npm, Git or compiler is needed on the target computer.

Downloading a Publisher or CMS ZIP does not publish it. Deployment and fees
need wallet approval in Qortal Hub. The Generic CMS can be published as an APP
or a WEBSITE where supported. To update an existing site's CMS, keep its
`qms-cms-config.json` in the new bundle.

## Verification

The release workflow built the DEB from the tagged commit and reused the
Publisher and CMS ZIPs only after the source rebuilt them byte for byte. It
ran the engine and Desktop suites, the packaged guided, functional,
bounded-scan and handoff acceptance, the security gate, clean-checkout
reproducibility, the three-artifact gate, SBOM and provenance generation, and
then downloaded every public asset again and checked its size and SHA-256.
