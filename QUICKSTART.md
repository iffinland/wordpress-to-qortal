# Quick Start

**Bundle v0.8.0-beta.14:** Desktop **0.8.0-beta.15** for Linux and Windows in one [GitHub prerelease](https://github.com/iffinland/wordpress-to-qortal/releases/tag/v0.8.0-beta.14). See the [release notes](docs/migration-studio/RELEASE-0.8.0-BETA.14.md).

**Migration Publisher 0.8.0-beta.6** is in a separate [Publisher-only release](https://github.com/iffinland/wordpress-to-qortal/releases/tag/publisher-v0.8.0-beta.6). See the [Publisher release notes](docs/migration-studio/RELEASE-PUBLISHER-0.8.0-BETA.6.md).

**Generic CMS 0.9.0-beta.11** is in a separate [CMS-only release](https://github.com/iffinland/wordpress-to-qortal/releases/tag/cms-v0.9.0-beta.11). See the [CMS release notes](docs/migration-studio/RELEASE-CMS-0.9.0-BETA.11.md).

**Fedora, openSUSE, Arch Linux and other systems without .deb packages:** download [qortal-migration-studio-0.8.0-beta.15-x86_64.AppImage](https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-beta.14/qortal-migration-studio-0.8.0-beta.15-x86_64.AppImage) and follow [INSTALL-LINUX.md](docs/migration-studio/INSTALL-LINUX.md).

**Windows:** download [qortal-migration-studio-0.8.0-beta.15-setup-x64.exe](https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-beta.14/qortal-migration-studio-0.8.0-beta.15-setup-x64.exe) and follow [INSTALL-WINDOWS.md](docs/migration-studio/INSTALL-WINDOWS.md). The Windows files are **not code-signed**: check the SHA-256, then choose **More info → Run anyway** in SmartScreen.

**Mac with Apple Silicon (M1 or newer):** download [qortal-migration-studio-0.8.0-beta.14-mac-arm64.dmg](https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-beta.13/qortal-migration-studio-0.8.0-beta.14-mac-arm64.dmg) and follow [INSTALL-MACOS.md](docs/migration-studio/INSTALL-MACOS.md). The app is **not notarized by Apple**: try to open it once, then choose **System Settings → Privacy & Security → Open Anyway**. The macOS version is still 0.8.0-beta.14; in the Americas, read the time zone note in that guide first.

## Beginner path — Qortal Migration Studio desktop app

This path needs **no Node.js, npm, Git, compiler or manual build**. Do not clone
the repository and do not run npm.

1. Download
   [qortal-migration-studio_0.8.0-beta.15_amd64.deb](https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-beta.14/qortal-migration-studio_0.8.0-beta.15_amd64.deb)
   and [SHA256SUMS](https://github.com/iffinland/wordpress-to-qortal/releases/download/v0.8.0-beta.14/SHA256SUMS).
2. Verify and install:

   ~~~bash
   sha256sum -c SHA256SUMS --ignore-missing
   sudo apt install ./qortal-migration-studio_0.8.0-beta.15_amd64.deb
   qortal-migration-studio
   ~~~

3. On first start the app asks once where to save your project
   files. Keep the suggested `Documents/Qortal Migration Studio` or choose another
   folder; the publication package for Migration Publisher is saved there.
4. Follow the [guided project and continuation guide](docs/migration-studio/DESKTOP-PROJECTS-TESTING.md). Use Project tools for detailed publishing and recovery controls.

The release also offers a **Migration Publisher Q-App ZIP** and a **Generic CMS
Q-App ZIP**. Downloading either ZIP does **not** deploy it. A downloaded ZIP
becomes a live QDN application only after an owner publishes it with wallet
approval. The Generic CMS can be published as an APP or a WEBSITE where the
verified package and current application flow support that service.

Migration Publisher **0.8.0-beta.6** detects the active account automatically and checks the exact package-bound name. Load the ZIP, check the summary (items, size, fee), press **Publish N items** and approve once in Hub. Confirmation runs in the background; **Check again** only reads QDN and never re-uploads. See the [Publisher guide](docs/migration-studio/MIGRATION-PUBLISHER-USER-MANUAL.md).

The Generic CMS can only read the catalog and authorize admin when it knows the
exact Qortal name it runs under. Open it as `qortal://WEBSITE/<name>/` or
`qortal://APP/<name>/` (for example `qortal://WEBSITE/developer%20iffi/`).
Percent-encoded path names from the URL or Hub globals are decoded before lookup,
so `developer%20iffi` and `developer iffi` mean the same name. Visitor query
parameters such as `?name=` are ignored for identity and cannot grant ownership.
The Generic CMS (since 0.9.0-beta.3) discovers the owner's content catalogs without a project-specific `qms-cms-config.json`. Owner settings and CMS content are separate QDN documents and survive replacement of the frontend.

## For developers / legacy Corbett Report CLI

> **This is the legacy command-line workflow.** Use it only when you are
> maintaining the legacy Corbett Report pipeline, whose profiles, manifests and
> QDN identifiers remain unchanged. The beginner path above is the current
> product.

This is the short version of the legacy CLI. For a click-by-click walkthrough, open `docs/ZORIN_LINUX_SETUP.md`.

## 1. Install Node.js 26 LTS

On Zorin OS / Ubuntu, open a terminal:

```bash
sudo apt update
sudo apt install -y curl
curl -fsSL https://deb.nodesource.com/setup_26.x | sudo -E bash -
sudo apt install -y nodejs
node --version
```

`node --version` must show `v26` or a newer major version.

## 2. Open the project folder

If you downloaded a ZIP, extract it first. Then open a terminal in the extracted folder:

```bash
cd ~/wordpress-to-qortal
```

The folder is correct when it contains `README.md`, `package.json`, and `scripts`.

## 3. Run setup

```bash
bash scripts/setup-linux.sh
```

This installs the project dependencies and creates `.env` on the first run.

## 4. Enter the WordPress login

```bash
nano .env
```

Set these values:

```env
WORDPRESS_BASE_URL=https://corbettreport.com
WORDPRESS_AUTH_MODE=session
WORDPRESS_LOGIN_URL=/login/
WORDPRESS_USERNAME=your-wordpress-username-or-email
WORDPRESS_PASSWORD=your-wordpress-password
WORDPRESS_APP_PASSWORD=

MIGRATION_PROFILE=corbettreport
QORTAL_NAME=Corbett
QORTAL_SITE_NAME=Corbett
QORTAL_CONTENT_NAME=Corbett
PUBLIC_AUTHOR_NAME=Corbett
QORTAL_NODE_URL=http://localhost:12391
```

Save with `Ctrl + O`, press `Enter`, then close with `Ctrl + X`.

Never share `.env`.

## 5. Check the setup

Start Qortal Hub and log in with the account that owns the `Corbett` name. Then run:

```bash
npm run doctor
npm run inspect
```

## 6. Record the existing QDN catalog once

```bash
npm run batch:init -- --from-qdn
```

This protects the existing Corbett Report archive. Do it only once.

## 7. Prepare a small first batch

```bash
CORBETT_BATCH_SIZE=10 CORBETT_RECENT_LIMIT=10 npm run batch:next
```

The terminal prints a folder such as:

```text
workspaces/corbettreport-batches/batches/2026-10-26_14-30-00_batch-0001_posts-000001-000010
```

Keep that folder path.

## 8. Publish the batch

In Qortal UI, open:

```text
qortal://WEBSITE/Corbett
```

1. Click `Browse Folder`.
2. Select the batch folder printed by the terminal.
3. Confirm the Qortal name is `Corbett`.
4. Keep `Skip already published` enabled.
5. Publish `CMS JSON`.
6. Publish `Full media`.

If the connection is slow, publish `Images`, `Documents`, `Audio`, and `Video` separately instead of `Full media`.

## 9. Adopt the posts in the CMS

Open:

```text
qortal://WEBSITE/CorbettReport
```

Open `Author Backend`, then `Imported`.

Use:

```text
Import source: Corbett
Manifest: cr-qdn-manifest
```

1. Click `Load Imported Content`.
2. Select the new posts.
3. Click `Adopt selected`.
4. Open `Posts`, filter to `Draft`, select the adopted posts, and publish them.
5. Open the public site and check that the posts appear in the correct order.

## 10. Finish the batch

Only after publishing and checking the public site:

```bash
npm run batch:complete
```

Then remove the large local files from that completed batch when you no longer need a retry:

```bash
npm run batch:cleanup
```

The next batch is prepared with `npm run batch:next`.

## 11. Check for later updates (desktop)

After the first migration, open the project in the Qortal Migration Studio desktop app and choose **Check for updates**.

1. Review the explicit counts: new, modified, unchanged, withdrawn and conflicting.
2. If the scan failed or is incomplete, do not treat it as “no changes”. Resume it or fix the source connection and scan again.
3. Resolve any conflicts. An externally changed QDN resource is not overwritten until you choose **Authorize source overwrite**.
4. Review the delta plan and fee estimate. Only changed resources are included.
5. Continue to **Publishing**, generate the handoff, publish through the existing Hub workflow, import the receipt and verify exact read-back.

A source deletion becomes a local withdrawal. It hides the item from the visible catalog and never deletes or modifies published QDN data.

There is no scheduled background sync. Every scan and publication is an explicit operator action.

## 12. Recover, clean up and inspect history

Open the project and choose **Recovery** (header or project card).

1. **Interrupted operations**: if the app or machine stopped during a run, the
   operation is listed with its last durable checkpoint. Choose **Resume** to
   continue idempotently, or **Dismiss** to abandon it. Nothing is retried
   silently.
2. **Ambiguous publications**: a submission with an unknown result is never
   sent again. Enter a read-only Qortal node URL and choose
   **Reconcile read-back**; only an exact bytes/hash match becomes verified.
3. **Cleanup**: choose **Preview cleanup** first. Only remotely verified media
   and its handoff payload copies are eligible; shared or unverified media is
   protected. **Quarantine eligible files** is reversible for the retention
   period (default 14 days). Use **Restore** inside that window. **Purge** is a
   separate irreversible action and reports the measured freed bytes.
4. **History**: the timeline shows publication evidence, transaction
   signatures, content hashes and cleanup/recovery records. Export a sealed
   snapshot at any time.
5. **Support bundle**: export a metadata-only diagnostics file. Credentials,
   cookies, wallet material and content bodies are excluded; the export is
   refused if a secret check fails.


## Update the CMS without updating Desktop

Download [Generic CMS 0.9.0-beta.11](https://github.com/iffinland/wordpress-to-qortal/releases/download/cms-v0.9.0-beta.11/qortal-migration-generic-cms-v0.9.0-beta.11.zip) and its [SHA256SUMS](https://github.com/iffinland/wordpress-to-qortal/releases/download/cms-v0.9.0-beta.11/SHA256SUMS). Keep the site's Qortal name and deployment identifier. The standalone ZIP discovers imported content automatically; preserve custom configuration when updating a bespoke frontend. Publication still requires owner approval in Hub. Desktop 0.8.0-beta.15 embeds CMS 0.9.0-beta.9 for new sites; update those sites with this ZIP too.
