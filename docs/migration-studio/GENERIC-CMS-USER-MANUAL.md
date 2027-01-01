# Generic CMS user manual

Generic CMS is the public QDN site runtime plus an owner-only admin area. It is not a QMS import wizard and it does not deploy itself. Visitors are read-only. Owner controls appear only after the connected Qortal account is verified as the on-chain owner of the hosted QDN name.

## 1. Public pages, navigation, and search

The header brand returns to **Home** and shows the configured **Site title** and **Tagline** on desktop and narrow screens (the tagline is truncated with an ellipsis when space is tight). On narrow screens (720 px and below) the navigation is behind a hamburger **menu** button in a compact header (Escape closes it and returns focus to the button; it also closes when you open a page). Posts and Search are in the menu unless you remove them. Configured navigation links open their public routes: posts, archive, search, pages, categories, tags, or gallery. **Gallery** and **Videos** are added when published galleries or videos exist. **Admin** is hidden from visitors and appears only for a verified owner.

An owner may add **Community chat** to navigation in **Site settings**. It opens the existing Qortal community group chat (“qortal official general chat”, group 127) through the documented `qortal://use-group/action-join/groupid-127` Hub link. In Qortal Hub desktop and Android the CMS asks Hub to open it; when the bridge is unavailable the menu shows the exact link with **Copy chat link** instead of pretending it opened. The chat is a navigation destination, not a second floating control.

After scrolling well past the first screen, a compact **Back to top** button appears at the lower right (above the phone safe area). It is keyboard focusable, respects reduced-motion preferences and moves focus to the main content after the jump.

The theme control (inside the menu on phones) changes light, dark, or system appearance. Inside Qortal Hub, **system** means the theme of Hub. When you change the theme in Hub, the site changes with it, also if you had chosen light or dark on the site. The Back button of Hub opens the previous page of the site; if the editor or the settings have unsaved changes, the site asks first. There is no owner/read-only badge. When ownership can be checked, a non-owner can use **Connect owner account** to ask Hub for identity/ownership verification, or **Retry verification** when the lookup must be repeated. A public site does not prove ownership.

Use public cards/titles to open posts and pages. Category, tag, and archive links filter listings. On search, type terms in the search box; quote a phrase to search that phrase. Use pagination where offered, post previous/next links when available, and the gallery slider's **Previous image** / **Next image** buttons, thumbnails and full-screen button. **Check for updates** only checks for a verified newer CMS release; it does not download or install anything.

## 2. Enter owner administration

Open **Admin** (the #/admin route). During lookup, the app shows **Checking QDN name ownership...**. If it cannot verify, it stays read-only: use **Connect owner account** or **Retry verification** and correct the Hub/name condition.

A verified owner sees these tabs in three groups: **Site** (**Overview**, **Site settings**), **Content** (**Posts**, **Pages**, **Categories & tags**) and **Media** (**Galleries**). **Posts** lists and creates posts; **Pages** lists and creates pages. The admin code loads only when you open Admin, so public visitors never download the editor. Publication actions revalidate owner identity immediately before Hub signing.

## 3. Overview and catalog

**Access** shows evidence fields: **QDN name**, **Account**, **Name record**, and **Verification**. Read them before making an owner change.

**Catalog** shows catalog state, source, generation time, counts for posts/pages/CMS-authored items/categories/tags, and **Refresh catalog**. Refresh reads the published catalog again. If it says no published catalog exists, publish the site through QMS and Migration Publisher first.

## 4. Site settings

Open **Site settings** and use these **Identity** controls:

| Control | Meaning |
| --- | --- |
| **Site title** | Public name, up to 120 characters. |
| **Tagline** | Public subtitle, up to 200 characters. Shown in the public header on desktop and phone layouts. |
| **Description** | Longer public description. |
| **Footer text (separate from the Qortal attribution)** | Optional footer copy, up to 500 characters. |
| **Public author name** | Public author metadata. |

Under **Navigation**, each item has a **Label** (up to 40 characters) and a **Target** picker (Home, Posts, Archive, Search, Gallery, **Community chat**, Admin or any existing page such as Files; choose **Custom link…** for any other link). The community-chat preset is optional: add it once and do not add a second chat shortcut. Reorder items with **Move up** / **Move down** or by dragging the handle; the order is saved in the settings document. **Remove** deletes an item while at least one remains; **Add navigation item** adds an item up to the visible limit of 16. The list shows every link visitors see, including the ones the CMS adds by itself (Posts, Search, Gallery, Videos): move or rename them like any other item. An automatic link you **Remove** stays away until you add it again. **Branding colors** exposes the actual color-key text fields used for the saved theme; light mode derives an accessible palette while preserving the accent.

**Save local draft** stores settings only in the browser. **Revert to published** abandons that working draft. **Preview draft** and **Stop preview** start/end local preview. **Publish settings…** opens the **Confirm settings publication** window (a modal dialog, a full-width sheet on narrow phone screens): inspect the destination, revision, fee and signer, then choose **Confirm publish** to request owner publication, or **Cancel** / **Escape**. The same window then shows the progress and the result (**Published and verified**, **Publication unconfirmed**, **Not published** including a revision conflict); use **Close** to dismiss it. Focus returns to **Publish settings…**. Drafts/previews are never public.

## 5. Posts and pages

Open **Posts**. **New post** begins CMS-authored post content; **New page** begins CMS-authored page content. Lists for **Local drafts**, **CMS-authored posts and pages**, and **Imported WordPress posts and pages** expose **Edit**. CMS-authored items also expose **Delete** (see *Deleting a post* below). Imported editing does not claim to re-import WordPress content. **Slug health and repair** presents flagged slugs and applicable repair action.

In the editor use each visible control:

| Control | What it does |
| --- | --- |
| **Title** | Public title, up to 200 characters. |
| **Slug** | URL component; new content can regenerate it, published slugs are protected. |
| **Excerpt** | Listing summary. |
| **Categories (comma separated)** / **Tags (comma separated)** | Comma-delimited public terms. Existing terms are offered as a datalist and as tappable suggestion chips, so terms stay consistent and are easy to reuse on a phone. |
| **Author** | Public author metadata. A new post is prefilled from the configured **Public author name**; you can overwrite it. A saved or published author is preserved. |
| **Content type** | Post/page where the editor offers the selection. |
| Body toolbar | **Heading**, **Small heading**, **Bold**, **Italic**, **Strikethrough**, **Color** (nine theme-aware text colors plus **Reset color**), **Link**, **Bullets**, **Numbers**, **Quote**, **Code**, **Image**, **Attach file**, **Table**, **Divider**, **Undo** and **Redo**. Selecting text opens a small bar with the most used of these. Type `/` at the start of a line or after a space to open the insert menu, which also has a ready **Download table**. Images and files go exactly where the cursor is; files can also be dropped or pasted into the text. Dropped images open the media window, because an image is published before it is inserted. |
| Link | Select text and choose **Link** (or Ctrl+K). The window says what a reader gets: a `qortal://` link opens in a new tab inside Qortal, an `https://` address is copied to the clipboard with a note next to the link, and `#/…` opens a page of this site. |
| Table | **Table** inserts three columns with a heading row. While the cursor is in a table, a bar offers **Add row**, **Add column**, **Delete row**, **Delete column**, **Heading row on/off** and **Delete table**. Files, images and links can be placed in cells. |

For published content, **Change slug (advanced)…** opens an explicit safeguard. Tick its confirmation checkbox, click **Unlock slug field**, then type the new slug. **Cancel** keeps it locked; **Cancel slug change** abandons the change. Use **Regenerate slug** when offered. A title change does not change a published slug.

The **Featured image** panel displays the current choice. Click **Choose a featured image** to open its picker. Choose a device file, **Use automatic featured image**, or **Publish without a featured image**. **Automatic choice** explains its candidate. Under **Choose an existing QDN image**, type caption/title in **Search**, click **Search QDN**, then choose an existing image.

Use **Save draft**, **Preview** / **Close preview**, and **← All posts** for local work. Leaving changed content asks **Save draft and leave**, **Discard changes**, or **Stay**. If the source changed, choose **Keep my edits** or **Accept upstream** after review. **Publish post…** opens the **Confirm post publication** window, a modal dialog (a full-width sheet on narrow phone screens). It lists the title, final slug, content resource, index, featured image, fee and signer. The window lists every resource that will be published (featured image, content, index or overlay, search index, and the page assignments when changed) and the total fee. **One Qortal Hub approval** covers all of them; Hub then publishes them one after another (not atomically) and each is verified afterwards, so a failure can leave some resources published (**Published, one step pending**). If Hub does not support the combined request, the CMS falls back to one approval per resource; it never falls back after a decline, a partial result or an unconfirmed result. Use **Confirm publish** to request owner publication, or **Cancel** / **Escape** to leave without publishing; focus returns to **Publish post…**. After you confirm, the same window shows the whole publication: the progress (**Publishing…**, waiting for Qortal Hub approval; keep it open and note that **Escape** does nothing while a signature request is in flight), then the result: **Published and verified**, **Published, one step pending**, **Publication unconfirmed** (never resent automatically; verify, then use **Publish post…** again to re-check) or **Not published**. Use **Close** to dismiss the result; it also stays visible next to the buttons. A draft is never published. Local drafts, pending publications, settings drafts and adoption records are stored in this browser per deployment and per verified owner address; a different Qortal account never sees them. Old unscoped drafts are hidden, and the admin drafts area shows only their count with a Delete button.

### Optional cross-publication to Q-Tube, Subwire and Quitter

Below the featured-image panel, **Also publish to other Qortal apps** offers three independent, unchecked-by-default destinations. Normal CMS publishing is unchanged when none is selected. Each selected destination adds its own QDN resource to the same **Confirm post publication** window, the same single Qortal Hub approval and the same fee quote; the window lists every destination resource identifier and the complete fee before you confirm.

| Destination | Requirement | What is published |
| --- | --- | --- |
| **Q-Tube** | One or more video attachments in MP4, M4V, WebM or OGV (Q-Tube rejects MKV and HEVC). The option stays disabled otherwise. | Every video is published once as a VIDEO resource under `qtube_vid_<token>` (additional videos use `_1`, `_2`) and its metadata at `<video>_metadata` with `tag1: qtube_vid_`. The CMS post is rewritten to reference the same resource, so the bytes are uploaded once. If a video already exists under the CMS media identifier, the confirmation dialog warns with its size and the total fee before uploading it again. |
| **Subwire** | A non-empty post body. | One DOCUMENT essay. The sanitized body is converted to Markdown (headings, paragraphs, lists, links, images, quotes and code); colour-only spans are flattened, and audio, video and file attachments are dropped because Subwire has no equivalent. A link back to the CMS post is appended. The featured image is converted to WebP in the webview canvas (bounded to 2 MiB) and embedded as the cover; if conversion is impossible, the dialog shows a clear error and SubWire is not published. If no featured image can be embedded (for example an unreachable QDN image), a small generated cover keeps the article compatible. The article is kept below Subwire's 5 MiB discovery limit (4 MiB enforced). |
| **Quitter** | Announcement text within 280 characters. | One public DOCUMENT post containing `text`, `timestamp` and `name`. The announcement is prefilled with `New publication: <title>` and the public post link, and you can edit it. It is created only on the first publish and never repeated on edits. |

The link back opens the same post or page in this CMS from Subwire, Quitter and Hub. Links inside the text to other pages of your site get their full address in Subwire. A Subwire essay published with an older CMS version keeps its old link until you publish the post again with **Subwire** selected; that updates the same essay.

Every eligible video attachment is handled, not only the first one. Destination identifiers are deterministic from the site and the CMS post id, so a retry after an unconfirmed or failed result targets the same coordinates and cannot create a duplicate publication. Together with a new Quitter announcement the CMS stores the small `qms-cms-crosspost` DOCUMENT, so that a post is announced only once; a missing or invalid record is harmless. A destination whose published content is already byte-identical is shown as already published and is excluded from the batch and the fee. After publication the dialog lists a separate result for the CMS post and for each destination (published and verified, not published, declined, unconfirmed — never resent, or not sent). A failed optional destination never hides a verified CMS publication: the CMS post is saved as published and the window reports **Published, one step pending**. Live Q-Tube/Subwire/Quitter behaviour must be confirmed in a real Qortal Hub session; the bundled tests cover the request shapes and failure states, not a live ecosystem publish.

### The publish window

After you confirm, the window shows every step:

1. **Waiting for Qortal Hub approval**: approve the request in Hub.
2. **Publishing…**: Hub sends the files and documents one after another. A bar shows the total, and each large file has its own bar. If the node does not answer, the row says that Hub is trying again. Keep the window open.
3. **Published — checking**: everything is sent. The site reads each resource back from QDN to make sure that it arrived. You can close the window now; you return to the list, and a note at the top of the admin screens shows the check and its result.
4. **Published and verified**: the check is finished.

Until the check ends, the same post cannot be opened and no other post can be published, so that nothing is overwritten. If the note says **not confirmed yet**, open the draft and choose **Publish** again; what has arrived is not sent twice. Videos, Downloads and Galleries work the same way. An older Qortal Hub sends no progress; the window then changes only when Hub has finished.

Posts can be shown on user-created pages: in the post editor, **Show on page(s)** lists the existing pages (for example Files); tick one or more. **Hide from home** removes the post from the home page's Latest posts (it stays in Posts, Archive and Search). Each page shows its own content followed by its assigned posts, paginated. Imported WordPress posts can be assigned too. The assignments are saved in the optional `qms-cms-sections` document and the publish confirmation lists it as an extra resource.

**Attach file** adds downloads, audio and video to a post. Allowed: text (txt, md, pdf, log, sha256, asc, srt, vtt, ini, conf, toml, yml, yaml), audio (mp3, m4a, aac, ogg, opus, wav, flac), video (mp4, m4v, webm, mov, ogv, mkv), archives (zip, 7z, rar, tar, gz, tgz, bz2, xz), documents (doc, docx, xls, xlsx, odt, ods, ppt, pptx, csv, json, rtf, epub) and programs (deb, rpm, AppImage, exe, msi, dmg, pkg, apk, iso, img). Files that could run code inside Qortal (html, htm, svg, js, mjs and similar) and scripts (sh, bat, ps1 and similar) are refused; attach a zip instead. Limits are checked before any signing: up to 2000 MB per file (the Qortal Hub limit), or 500 MB when your Hub uses the public gateway node. Publishing needs free disk space on your node of about 2.2 times the file size. The file is read when you pick it (important on Android, where the picker can revoke access); you can keep writing meanwhile, and the file still lands where the cursor was. In the editor an attachment looks as it will in the post. Its bar has **drag**, **Move up**, **Move down**, **Edit** and **Remove**; **Edit** holds the **Display title** and, for video, an optional poster image. Without a poster a frame about one second into the video is used, or a neutral placeholder if the device cannot decode it. Each attachment (and each poster) is its own QDN resource (AUDIO, VIDEO, FILE or IMAGE) named by its SHA-256 and reused when it is already published; they are part of the same single Hub confirmation as the post, and the confirmation window lists every resource and the total fee. Large files are sent to Hub by file reference, not base64.

When a post is viewed, attachments become: an **audio player** with the title and **Download** (nothing loads until you press play); a **video card** that plays in place, with **Larger view** (a window with a **Full screen** button) and **Download**; and **file cards** with an icon that carries the file extension, the size and **Download**. Inside Qortal Hub, **Download** asks Hub to save the file under its real name. Programs carry a short warning, and programs and archives have **Copy SHA-256** so a visitor can check the file. Text files up to 256 KB show their first four lines on the card. **Preview** opens text, md, csv, json and pdf files in a window that fills the screen on phones (Escape or **Close** returns focus to the button; page scrolling is locked while it is open). md is shown as safely rendered Markdown and other text as plain text, the first 256 KB only. A PDF up to 25 MB shows its pages (the first 30); when the device cannot draw them, the extracted text is shown instead.

### Deleting a CMS-authored post

Only CMS-authored posts and pages have **Delete**; imported WordPress originals are never erased by the CMS. Imported text and featured images remain editable through CMS edit overlays. Clicking **Delete** opens an explicit confirmation. Tick **I understand that historical QDN data is not physically erased**, then choose **Delete from CMS**. One owner-approved batch writes a deletion marker over the item's existing content resource (the identifier stays the same), removes the item from the CMS index, search index and page assignments, and therefore from public listings, categories, tags and navigation. Older QDN versions and copies outside this CMS are **not** physically erased. If the result is unconfirmed it is not resent automatically; use **Retry removal** only to re-check the same coordinates. A successful removal cannot be undone from the CMS.

### Categories and tags

Open **Admin → Categories & tags** to manage the taxonomy used by CMS-authored content. **Rename** changes the display name while keeping the stable term id and URL slug, so every existing CMS item keeps its classification and links stay valid. **Delete** asks for confirmation and removes the term from every CMS-authored item; imported WordPress taxonomy is read-only and such rows are disabled with an explanation. A term that imported content still uses is refused rather than silently rewritten. Suggestions while editing come from the published catalog.

## 6. Media and galleries

Publishing a gallery (**Publish gallery…**) opens **Confirm gallery publication**, which lists every new image resource and the gallery catalog with the total fee; one Hub approval publishes them all, with the same per-resource verification and partial-failure behavior as posts. Site settings are also published through the combined request.

The **Media** dialog provides **Upload from this device** with a file picker and **Publish** for selected files. **Existing QDN media** has **Search** (caption/title) and **Search QDN**, then a selectable result. **Close** exits without further selection.

In **Galleries**, **New gallery** begins a gallery and **Edit / add batch** opens one. Set **Gallery title**, **Slug** (or **Regenerate slug**), and **Description**. Existing images have **Caption**, **Alt text**, **Move up**, **Move down**, and **Remove**. Under **Add a batch of local images**, select multiple files up to the shown maximum, set each **Caption**, or **Remove** it before publishing. Under **Reuse existing QDN media**, click **Add** beside a result.

Use **Publish gallery…** only after reviewing the gallery and then confirm the owner flow in Hub. **← All galleries** returns without publishing. A gallery becomes public only through this explicit confirmed owner publication.


### Videos page

1. Open **Admin → Media → Videos** and choose **Add New Video**.
2. Upload a video file, or paste a Q-Tube link to use a video that is already on Qortal.
3. Give it a title. A description, playlist and cover image are optional.
4. Choose **Publish**. The file and the video list go out in one Hub approval.

The first video adds **Videos** to the site menu. Visitors can search, sort, choose a playlist, like, comment and share. Removing a video takes it off the page; the file stays on QDN.

### Download page

1. Open **Admin → Media → Downloads** and choose **Add New Download**. Enter the name and version, then add the files. The system (Windows, macOS, Linux) is read from the file name and can be changed.
2. Open **Pages → Add New Page** and choose **Start with a download page**, then publish the page.
3. For a new version, choose **Add version** in Downloads. The page shows it without being edited, with older versions folded below.

To put a list into any other text, type `/download` in the editor. Under **Edit** the list can show one program only, or follow a release list that somebody publishes on QDN (format `qms-update-registry@1`). This is optional.

A Q-App cannot read GitHub. A GitHub file can be added by hand as a web link; visitors copy that link and open it in their web browser.

### Listening to a post

- **Your own recording:** type `/spoken` in the editor and choose an audio file. Readers see **Listen to this article**.
- **Device voice:** without a recording, a voice of the reader's own device can read the post. The button appears only on devices that have a voice. Turn it off under **Settings → Listening**.

## Templates

Generic CMS separates presentation from content and publishing. The owner selects
one template in **Admin → Site settings → Appearance**:

- **Default** — the original neutral QMS site layout.
- **Magazine / News** — editorial hero, image-led stories, sections and a news grid.
- **Portfolio** — project gallery, services/about/contact sections, consistent case-study pages.
- **Documentation / Knowledge Base** — category sidebar, guide index, technical reading layout and search.
- **Photography / Gallery** — full-bleed visual hero, masonry albums and full-size image viewing.
- **Business / Services** — professional service cards, completed projects, about and contact sections.
- **Video / Media** — featured video, series collections and embedded playback through existing CMS media.
- **Personal Journal** — warm introduction, chronological timeline, topics and calm journal-style articles.

Switching templates changes presentation only. Posts, pages, categories, tags,
media, links, navigation, search, owner controls and publication state are
preserved. No template introduces a new content type or a separate data store.

## Known limitations (Generic CMS 0.9.0-beta.1)

Q-Tube, SubWire and Quitter content is public and permanent. SubWire Markdown drops text colors, audio, video and file attachments. Q-Tube rejects MKV and HEVC. Legacy unscoped drafts are delete-only. Deleting a CMS item removes it from this CMS catalog and overwrites its mutable content resource with a tombstone under the same identifier; historical QDN versions and copies outside the CMS are not physically erased. Imported WordPress taxonomy and content cannot be renamed or deleted from the CMS. The three-artifact release gate was not run for this source handoff, and no GitHub release was published. Desktop 0.8.0-beta.1 and Publisher 0.8.0-beta.1 remain unchanged.

## Post quick actions — CMS 0.9.0-beta.3

Every post in all eight presentation templates now has a compact Like, Share and Comments bar. Static pages and lists have only the Share button; likes and comments belong to posts and videos.

- **Like:** connect an account with a registered Qortal name and approve the public DOCUMENT publication in Hub. Each name has one deterministic like resource per post; repeating the action cannot create an additional counted like for that name. The displayed count comes from readable QDN resources, not an optimistic increment. A `+` indicates a bounded lower count rather than a complete total.
- **Share:** copies the complete Qortal post link, including a non-default APP/WEBSITE identifier. If clipboard access is unavailable, the link is displayed for manual copying.
- **Share on other screens:** pages, galleries and every post, video and gallery in a list have their own **Share** button. **Share this page** at the bottom copies the address of whatever is open, such as a category or an archive month. Use these buttons because the address bar of Qortal Hub shows only the address of the whole site. If the device does not allow copying, the address is shown so that you can copy it yourself.
- **Copy for chat:** every published video, on the **Videos** page and inside posts and pages, has this button. It copies a link that Qortal Hub shows as a player. Paste it into a Qortal chat message and send it; people in the chat can watch the video there. Use one video per message. **Share** copies the address of the page instead.
- **Comments:** opens the comments below the article. Comments load only on request, ten resource summaries at a time. Readers can publish plain-text comments of up to 4,000 characters and connect to edit their own comments. Text is escaped, not rendered as HTML.

Likes and comments require Qortal Hub and may incur a QDN publishing fee. Hub supplies account permissions and publication confirmation. Successful submission is reported as submitted; other readers see it after QDN propagation. Failed searches and unreadable resources show a retry action. An unsuccessful comment submission keeps the current draft and resource identifier for retry during the current page session.

Engagement belongs to the hosted deployment, site id and stable post id. Editing a post title or slug keeps its engagement. Another CMS deployment or post has a separate scope. This system does not import WordPress comments or reuse the reference site's engagement records.

### Install the independent CMS update

[Download CMS 0.9.0-beta.11](https://github.com/iffinland/wordpress-to-qortal/releases/download/cms-v0.9.0-beta.11/qortal-migration-generic-cms-v0.9.0-beta.11.zip) and verify it with the release's [SHA256SUMS](https://github.com/iffinland/wordpress-to-qortal/releases/download/cms-v0.9.0-beta.11/SHA256SUMS). Keep the Qortal name and deployment identifier. This standalone ZIP discovers imported catalogs automatically; preserve custom project configuration (`qms-cms-config.json`) when updating a bespoke frontend. Updating the generic CMS does not migrate or reset the site's content. Desktop 0.8.0-beta.15 embeds CMS 0.9.0-beta.9 for new sites; update those sites with this ZIP too. No QDN registry transaction is included in this GitHub delivery.

CMS 0.9.0-beta.11: signing in, likes and comments wait up to 5 minutes for your answer in Hub, links to Qortal names with a space open, and the site follows the theme and the Back button of Hub.

CMS 0.9.0-beta.9: a new post editor with tables and files at the cursor, larger attachments, a **Videos** page, **Downloads** lists, listening to posts, **Share** buttons, **Copy for chat** for videos, and publishing progress in the window. Each is described in this manual.

CMS 0.9.0-beta.8: a gallery opens as a slider — a large image with **Previous image** and **Next image** buttons, a counter and the caption, and a thumbnail strip below (click a thumbnail to show that image). Keyboard arrows and swipe also change the image. The button on the image opens it full screen; **Close full screen** or Escape closes it. The gallery list shows each gallery with a preview image, its name and the number of images.

CMS 0.9.0-beta.7: when a Qortal name has several imported catalogs (for example after a second import), the site shows the newest readable one instead of an error. The owner sees a notice naming the catalog date; to show another catalog, choose it in Admin → Content connection. A name with no connected catalog now says so plainly.

CMS 0.9.0-beta.5 is a security update with no visible change: PDF text previews use pdfjs-dist 6 and HTML sanitizing uses DOMPurify 3.5.

## Administration — 0.9.0-beta.6

Admin opens as its own full-screen workspace, laid out like the WordPress admin. Use the side menu:

- **Dashboard**: counts, recent posts, catalog status and your account. Content connection is shown here.
- **Posts** and **Pages**: list tables. Hover a row for **Edit**, **Delete** and **View**. **Add New** opens the edit screen; the **Publish** box on the right publishes through Qortal Hub.
- **Posts → Categories** and **Posts → Tags**: add a term on the left. In the table, **Edit** changes the name and slug and **Delete** removes the term. Imported terms are changed in your site's CMS index; the imported QDN data stays as it was. A deleted imported term appears under **Hidden**, where **Restore** brings it back.
- **Media → Library**: upload files, then click a file to edit its title and alternative text, copy its URL, or **Delete from library**. Choose **Deleted** in the filter to restore a file. QDN files themselves cannot be erased; posts that already use a file keep working.
- **Media → Galleries**: **Add New Gallery**, or **Edit** and **Delete** a gallery. Deleting a gallery keeps its images in the media library.
- **Appearance → Menus**: the site navigation.
- **Users → Coauthors** (owner): enter a registered Qortal name, choose **Add coauthor**, then **Review coauthor changes** and approve in Hub. Coauthors open Admin with their own account and publish under their own name. Remove a name the same way.
- **Users → Publisher imports** (coauthor): choose which of your Migration Publisher catalogs this site shows.
- **Settings → General**: site identity, template and colors.

Every change that publishes asks for approval in Qortal Hub and may cost a small QDN fee.


## Independent installation — 0.9.0-beta.3

Publish this CMS ZIP under the same Qortal name that published the imported data. APP and WEBSITE are both supported; the CMS can replace the Publisher at the same APP address or use the other service. The presentation bundle and the DOCUMENT content are independent. No new import or per-project `qms-cms-config.json` is needed for a single discoverable project. A CMS can also be installed first: publish native posts immediately, import later, then refresh the connection.

The CMS searches the connected node for this owner's supported manifests. One verified catalog connects automatically. If several projects exist, the verified owner opens **Admin → Content connection**, chooses **Imported site**, then **Confirm content connection**. This publishes one small connection document with the normal Hub approval and possible network fee. APP and WEBSITE share this selection when their deployment identifier is the same. **Refresh connection** repeats read-only discovery without an upload.

An unavailable catalog is reported separately from an empty account; wait for QDN loading and refresh. A green Publisher upload/read-back verifies its resources, but cannot prove that a separately installed frontend has connected to the catalog. Check both the public homepage and Admin post/page lists.

CMS-authored items appear alongside imports. Open an imported item in the editor to change its text or featured image. These edits are published separately from the imported original. Reinstalling the CMS does not delete those QDN documents. Existing explicit project configurations remain supported; retain custom branding/configuration when updating a bespoke frontend. See [the content connection contract](CMS-CONTENT-CONNECTION.md).


## Attachment recovery — 0.9.0-beta.4

Picked attachment files and video posters are also saved in browser IndexedDB under the verified owner and deployment. Wait for the attachment notice before leaving the editor. A saved file can be restored when reopening its draft on the same device/browser. It is not a backup: clearing browser site data, storage eviction or moving to another device removes the local copy. If browser storage is unavailable/full, the editor warns that the file is available only in the current session.

Attachment checks run before the confirmation dialog. A missing local file may be reused if its exact QDN coordinate is READY; an unavailable file or poster blocks approval with an actionable message while keeping the post text. Selecting a new poster for a remote video uploads the poster without requiring the original video. Removing a local draft also removes file captures that no remaining draft uses.

For Q-Tube, the original capture is resolved before changing the VIDEO identifier. Multiple distinct videos are included once each; duplicate nodes reuse the same file. An existing CMS video may need to be downloaded, checked and uploaded under Q-Tube coordinates; the pre-approval preparation and warning make that extra work visible. A replacement at a fixed Q-Tube identifier is verified by streamed size/SHA-256 read-back, so verification can download the video and take extra time/bandwidth. An older READY version is not sufficient proof.

Cancel keeps the local file. Unconfirmed publication keeps the file and its original publication timestamp; retry uses the existing pending-publication safeguards. Files are removed from the local capture store after the CMS resources are verified. Featured-image bytes selected before reopening a draft still need to be selected again; publishing now explicitly blocks instead of silently omitting that image. Choosing automatic imagery or Publish without a featured image clears that pending choice.
