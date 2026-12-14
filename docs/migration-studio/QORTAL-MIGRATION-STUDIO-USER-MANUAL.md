> Current Desktop 0.8.0-beta.15 (Linux and Windows; macOS 0.8.0-beta.14): see [the complete project and continuation guide](DESKTOP-PROJECTS-TESTING.md). Older technical controls below remain available through Project tools.

# Qortal Migration Studio user manual

Desktop **0.8.0-beta.15** runs on Linux and Windows; Macs with Apple Silicon use **0.8.0-beta.14** (the Windows files are not code-signed and the macOS app is not notarized by Apple; see [INSTALL-WINDOWS.md](INSTALL-WINDOWS.md) and [INSTALL-MACOS.md](INSTALL-MACOS.md)). It opens **Guided mode** by default, saves publication packages in the project files folder you choose on first start (default `Documents/Qortal Migration Studio`), and embeds Generic CMS 0.9.0-beta.9 for new sites. Follow the [current guided project workflow](DESKTOP-PROJECTS-TESTING.md): website address → content selection → Qortal destination → review and prepare. The app fills in site information and automatically runs local preparation. Import the Publisher confirmation for independent verification; larger selections continue in verified groups. Settings & help includes project backup/restore, node settings and text size.

Desktop 0.8.0-beta.6 adds to the guided **Content options and download limits** section: **Maximum files per preparation**, **Items per publication package** (1–1000), **Exclude WordPress items (IDs)** and **Content only** (publish no application bundle; an existing APP under the name is untouched). See the [project guide](DESKTOP-PROJECTS-TESTING.md#new-in-beta6).

The detailed controls below remain available through **Advanced tools**. QMS prepares local material; Qortal Hub performs wallet signing and approval.

## 1. Dashboard: create or resume a site

Choose **New site/project — new identity and catalog** for a new migration. Enter **Project Name** as a recognizable local label, such as `My magazine 2026`; it is not the WordPress URL or Qortal name. A new project creates an independent site identity and catalog even if another project uses the same Qortal name.

Use **Continue this site** only to resume that local project. Its controls open **History & diagnostics**, **Sync**, **Recovery**, and **Publishing**. **Open workspace folder** reveals the local workspace; choose a different workspace before creating a project if it lacks disk space.

**Pictures and files that cannot be downloaded (since Desktop 0.8.0-beta.9).** Some websites refuse to give out certain files, for example media in paid articles or files protected against use on other sites. Such a file no longer stops preparation: it stays a link to the original website, and the rest is packaged. When the package is ready, open **picture(s) or file(s) stay links to the original website** to see each file and why it was not downloaded. Files larger than **Maximum file size** are treated the same way.

**Websites that limit downloads (since Desktop 0.8.0-beta.10).** Some websites answer with HTTP 429 when they get many requests. Desktop then waits and continues by itself; the message shows which website it is waiting for. If the website still limits downloads after several waits, preparation pauses and tells you how long to wait before **Continue saved work**. Files from another website stay links to the original instead.

**Podcast audio (since Desktop 0.8.0-beta.10).** If the website publishes a podcast, the audio file of each selected post is imported with it, and a player appears at the top of the post. If the audio is on another address, for example `www.` instead of the plain domain, keep **Also copy media hosted on other websites** selected. Audio files make the package larger; **Maximum file size** applies to them too. To add audio to posts that you imported earlier, select and prepare those posts again.

**Package size (since Desktop 0.8.0-beta.9).** Migration Publisher opens packages up to 512 MB. If the pictures and files of one content group are larger, Desktop puts as many items as fit into the package; the rest come in the next package after you publish and verify the first. If a single item is larger than 512 MB, lower **Maximum file size** or exclude that item.

**Project files folder (since Desktop 0.8.0-beta.8).** On first start the app asks where to save your project files and suggests `Documents/Qortal Migration Studio`. Choose **Use this folder** or **Choose another folder…**. The publication package for Migration Publisher and support files are saved there, one folder per website; **Show publication package** opens that folder with the file selected. Change the folder later in **Settings & help** (**Open folder**, **Change folder…**). Packages made earlier stay where they were saved. Internal project data stays in the workspace.

## 2. Project setup wizard

The numbered step bar is the operating order. **Back** returns to a saved prior step; **Continue** saves this screen. **Back to dashboard** exits setup. Resolve any **Check this step** message before moving forward.

### Step 1 — Choose the source CMS

Choose the card for the source CMS, normally WordPress. The card exposes the adapter's version, contract, supported **Content**, **Auth**, terms, states, assets, and reported unsupported features. This is capability information; select the adapter that actually matches the source, then click **Continue**.

### Step 2 — Connect to WordPress

1. Enter the base address in **WordPress site URL**, for example `https://example.org`. Do not add `/wp-json/wp/v2`: QMS discovers the REST root.
2. Select **Authentication mode**:
   - **Public REST API (no login)** reads public published content.
   - **Application password (recommended)** uses a revocable WordPress application password for protected media, drafts, or private content.
   - **Login session (legacy)** uses the normal WordPress login password and may be blocked by a host.
3. With a signed-in mode, enter **Username**. Application-password mode shows **Application password**; session mode shows **WordPress login password**.
4. Tick **Remember credentials in the Linux keyring** only when a keyring is available and you want the local-machine convenience. Otherwise credentials remain in memory for this session. They are never put in project files or logs.
5. Click **Test connection**. Check the returned site name, address, authentication state, content-type counts, warnings, and unsupported features. It performs no publication. Click **Continue** for the intended source.

### Step 3 — Qortal destination

| Exact UI control | What to enter/select and effect |
| --- | --- |
| **Target Qortal name** | Exact registered name, 3–40 UTF-8 bytes. It is the planned target; remote ownership is checked later. |
| **Website title** | Visitor-facing CMS title. |
| **Tagline** | Optional subtitle shown under the site title. |
| **Website description** | Optional site description. |
| **Website template** | **Generic CMS (recommended)** includes a website bundle. **Content only (no website bundle)** intentionally omits it. |
| **Website hosting service** | Choose **APP — application bundle** or **WEBSITE — classic QDN website**. They are separate deployments. A new project starts with WEBSITE. Set the category and tags in the guided destination step or in **Project settings**. |
| **Accent colour** | Theme color such as `#4da3ff`. |

**Generated site identity** and namespace are automatic, immutable values; do not try to type them. **Advanced details** explains that the public CMS uses identifier `default`. Read the service warning: switching APP/WEBSITE creates another deployment; it does not overwrite the existing service. Click **Continue**.

### Step 4 — Import preferences and source scan

Set **Items prepared per batch** to the number for this run (default 15; use 1 for a one-item run). It is not a total-site limit. Tick each required **Content types** option. **Published after** and **Published before** are optional UTC-inclusive dates; blank means no bound. **Applied published-date filter** shows the effective interval. **Exclude WordPress items (IDs)** takes comma-separated numeric post or page IDs; they are sent to WordPress as `exclude`, never requested, and never planned or published.

Open **Advanced storage, media and recovery settings** only when needed:

| Control | Meaning |
| --- | --- |
| **Minimum free disk (GiB)** | Space QMS must retain in the workspace. |
| **Maximum download per run (GiB)** | Download ceiling; 0 is unlimited. |
| **Maximum file size (MiB)** / **Maximum files per run** | Per-run media safety limits. |
| **Unknown-size policy** | **Reject the plan**, **Account at the per-file cap**, or **Account at the per-file cap as an estimate**. Unknown is never zero. |
| **Media concurrency** | Parallel download count, 1–32. |
| **Download external media (default is link-only)** | Fetch outside-host media only when deliberately selected. |
| **Re-include reserved items for preparation** | Recovery setting; it never marks material published. |
| **Also download media-library attachments the post never references** | Normally leave off; it can add many files. |

Under **Source scan**, choose **Quick scan — selected batch (recommended)** for a bounded scan. Set **Index up to (newest matching items)** from 1–100, click **Run quick scan**, then **Confirm quick scan and continue** when prompted. This prevents Continue from silently starting an unbounded scan.

Use **Full site inventory (explicitly chosen; can be very long)** only when every selected content type, taxonomy, and media item is necessary. Tick **I understand this can crawl the entire site before any content is prepared**, then click **Run full inventory** or **Confirm full inventory and continue**. During a scan, **Pause** preserves its checkpoint; **Cancel scan** ends the attempt while keeping verified files; **Resume interrupted scan from checkpoint** resumes an offered checkpoint.

Read discovered/scanned/selected counts, scope, API pages, dependencies, terms, and warnings. **Check disk** reports free space, reserve, and fit. Continue only after an explicit completed scan.

### Step 5 — Plan review and local approval

Click **Refresh preview** to create the local `qms-plan@1` preview. Inspect **Selected**, **Scanned**, **New**, **Modified**, **Route-only**, **Unchanged (verified)**, **Reserved pending**, and **Conflicts**; use **Technical details** only for a displayed planning failure. An empty selection cannot be approved.

Click **Approve local preparation** to reserve identity mappings and write the ready plan. It does not sign, spend QORT, or publish.

## 3. Publishing: handoff, receipt, and exact verification

Open **Publishing** for the ready plan. In **Completed plan**, choose the plan. Tick **USE** for each resource; inspect its type, title, QDN identifier, status, and media count. Click **Generate handoff package**. This creates local, hashed bytes only.

At **Handoff ready**, click **Export Publisher package (.zip)**, then open it in Migration Publisher in Qortal Hub. **Open handoff folder** only reveals the local handoff directory.

After Publisher returns a result, use **Import Publisher receipt and verify QDN** in this order:

1. Choose the saved **Handoff package**.
2. Optionally enter a local/forwarded URL in **Qortal node for read-only verification** (for example `http://127.0.0.1:24991`); use **Test connection** and **Save as preferred node**.
3. In **Publisher receipt JSON**, choose the JSON saved by Publisher, then click **Import receipt**. Receipt results are Publisher-reported evidence, not remote proof.
4. Set **Verification attempts** if needed and click **Run independent QDN verification**. QMS reads every resource and compares length and SHA-256.

**Package existing handoff (.zip)** packages the selected handoff without recreating resources. **Open selected handoff folder** reveals it; After verification the website's Qortal address is shown: choose **Copy website address** and paste it into the address bar of Qortal Hub. Only **remote verified** means exact read-back matched. **submitted**, **pending confirmation**, and **ambiguous** are not success and are never auto-resubmitted. **failed**, **declined**, and **blocked** require explicit later action.

