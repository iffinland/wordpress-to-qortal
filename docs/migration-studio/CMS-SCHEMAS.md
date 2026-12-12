# CMS QDN schemas (0.7.0)

All CMS resources are published under the exact site QDN name. They are
additive: the QMS manifest and its indexes remain the source of imported
content and are not rewritten.

## Runtime host binding and offline cache isolation

Every newly generated `qms-cms-config.json` carries a `deployment` binding:

```json
{
  "deployment": {
    "service": "APP",
    "name": "NASA-Official",
    "identifier": "default"
  }
}
```

At runtime the CMS derives the current APP/WEBSITE triple from Qortal's hosted
context, never from visitor query parameters. It accepts a runtime config only
when its deployment, `site.ownerName`, and `admin.qdnName` agree with that
context. Existing configs without `deployment` are accepted only when both
name fields agree; they are still cached under the current host triple.

The dataset cache format is `qms-cms-dataset-cache@2`. Its binding contains the
source, hosted service/name/identifier, catalog manifest identifier and
`site.id`. A fallback is available only when every binding value and the cached
dataset site id match. Version-1 cache entries and mismatched manifests or
references are ignored rather than displayed. This is intentionally fail-closed:
an unavailable NASA catalog is an unavailable/empty state, never another
site's cached posts.

The canonical public application route is always
`qortal://APP/<registered-name>/` (or `qortal://WEBSITE/<registered-name>/`).
QMS therefore publishes its site shell at identifier `default`. A project
manifest, content and media remain namespaced and bound in the generated
runtime config; only the public APP/WEBSITE shell uses the canonical slot. A
missing, invalid or mismatched `qms-cms-config.json` must clear the catalog
identifiers and display a diagnostic instead of trying template defaults.

## qms-cms-site-settings@1

Resource: `DOCUMENT / <name> / qms-cms-site-settings`

```json
{
  "schema": "qms-cms-site-settings@1",
  "version": 1,
  "revision": 2,
  "previous_revision": 1,
  "updated_at": "2026-11-05T00:00:00.000Z",
  "published_by": { "address": "Q...", "name": "developer iffi" },
  "site": {
    "title": "Developer Iffi",
    "tagline": "Notes",
    "description": "Long description",
    "footerText": "Owner footer text",
    "publicAuthor": "Developer Iffi"
  },
  "navigation": [
    { "label": "Home", "href": "#/" },
    { "label": "Posts", "href": "#/posts" }
  ],
  "theme": {
    "colors": {
      "accent": "#4da3ff",
      "background": "#0b0f14",
      "surface": "#121820",
      "text": "#e8edf4"
    }
  },
  "integrity": { "algorithm": "sha256", "value": "sha256:..." }
}
```

Rules:

- `revision` is a positive integer. Publication reads the current remote
  revision and refuses to overwrite a newer one.
- Navigation accepts internal `#/` routes or http(s) URLs only.
- Colors must be CSS colors; the owner accent is preserved in both themes.
- `integrity` covers the document with the integrity field removed.
- Drafts are local only. There is no publish without a fresh owner
  revalidation and Hub approval.

## qms-cms-native-index@1

Resource: `DOCUMENT / <name> / qms-cms-native-index`

```json
{
  "schema": "qms-cms-native-index@1",
  "version": 1,
  "revision": 3,
  "site_id": "generic-site",
  "updated_at": "2026-11-05T00:00:00.000Z",
  "published_by": { "address": "Q...", "name": "developer iffi" },
  "categories": [{ "id": "cms-category-news", "name": "News", "slug": "news" }],
  "tags": [{ "id": "cms-tag-qortal", "name": "Qortal", "slug": "qortal" }],
  "entries": [
    {
      "id": "cms-native-post-...",
      "type": "post",
      "title": "A CMS post",
      "slug": "a-cms-post",
      "status": "published",
      "excerpt": "Summary",
      "category_ids": ["cms-category-news"],
      "tag_ids": ["cms-tag-qortal"],
      "created_at": "2026-11-05T00:00:00.000Z",
      "updated_at": "2026-11-05T00:00:00.000Z",
      "published_at": "2026-11-05T00:00:00.000Z",
      "contentHash": "sha256:...",
      "qdn": {
        "service": "DOCUMENT",
        "name": "developer iffi",
        "identifier": "qms-cms-...-post-a-cms-post-..."
      }
    }
  ]
}
```

Entries use the same shape as QMS index entries. Content resources use
`qms-qdn-content@1` with `body.html`, `identity.slug`, `dates`, `authors`,
`terms` and `qdn`. The viewer merges this supplement with the QMS manifest
indexes. Imported content wins a slug collision; the editor blocks such a slug
before publication.

### Owner catalog overrides and the media library

The owner's native index may also carry two optional fields. Older readers
ignore them.

```json
{
  "overrides": {
    "categories": {
      "category:12": { "name": "New name", "slug": "new-name" },
      "category:13": { "deleted": true, "name": "Old term", "slug": "old-term" }
    },
    "tags": {},
    "media": {
      "IMAGE/<name>/<identifier>": { "title": "Title", "alt": "Alternative text" },
      "IMAGE/<name>/<other>": { "deleted": true }
    }
  },
  "media": [
    {
      "service": "IMAGE",
      "name": "<name>",
      "identifier": "qms-cms-img-...",
      "title": "Uploaded file",
      "mime_type": "image/png",
      "uploaded_at": "2026-12-11T00:00:00.000Z"
    }
  ]
}
```

- `overrides.categories` and `overrides.tags` rename, re-slug or hide a term
  by its id, including imported terms. A hidden term disappears from the
  site and from every item's term list. Its name is kept so the admin can
  list it under Hidden and restore it.
- `overrides.media` sets the title and alternative text of a media file, or
  removes it from the media library and the site catalog.
- `media` lists the files uploaded through the Media Library, so they stay in
  the library after a reload.
- The imported QDN resources are never rewritten. Only the site owner's index
  applies overrides; a coauthor's index adds content only.

## qms-cms-coauthors@1 and qms-cms-imports@1

Resources:

- `DOCUMENT / <site name> / qms-cms-coauthors`, published by the site owner.
- `DOCUMENT / <coauthor> / qms-<site hash>-qms-cms-imports`, published by each
  coauthor. It lists the Publisher catalogs that coauthor connects to the
  site. `<site hash>` is the first 20 hex characters of the SHA-256 of the
  lowercased site name.

```json
{
  "schema": "qms-cms-coauthors@1",
  "version": 1,
  "canonical_site_name": "<site name>",
  "owner_address": "Q...",
  "revision": 2,
  "authors": [{ "name": "Writer", "address": "Q..." }]
}
```

- The owner manages the coauthor list on the Users screen. Each name is
  pinned to its address when the list is published.
- A coauthor publishes editorial documents under their own name: the native
  index, the edit overlay, galleries, sections and settings. Each uses the
  same `qms-<site hash>-<identifier>` form, so one name can work on several
  sites.
- The site merges the content of every active coauthor. Removing a coauthor
  removes their content from the merged catalog at the next refresh. Their
  QDN resources stay under their own name.

## qms-cms-gallery@1

Resource: `DOCUMENT / <name> / qms-cms-galleries`

```json
{
  "schema": "qms-cms-gallery@1",
  "version": 1,
  "revision": 4,
  "site_id": "generic-site",
  "updated_at": "2026-11-05T00:00:00.000Z",
  "published_by": { "address": "Q...", "name": "developer iffi" },
  "galleries": [
    {
      "id": "gallery-...",
      "slug": "trip",
      "title": "Trip",
      "description": "Photos",
      "createdAt": "2026-11-05T00:00:00.000Z",
      "updatedAt": "2026-11-05T00:00:00.000Z",
      "images": [
        {
          "service": "IMAGE",
          "name": "developer iffi",
          "identifier": "qms-cms-media-...",
          "mimeType": "image/jpeg",
          "bytes": 123456,
          "sha256": "sha256:...",
          "caption": "Caption",
          "alt": "Alt text",
          "width": 1600,
          "height": 900
        }
      ]
    }
  ]
}
```

Rules:

- At most 10 newly selected images per publication batch. A gallery can grow by
  repeated batches; there is no lifetime cap.
- Gallery images are ordinary QDN resources. Identifiers are content-addressed
  and reused when identical bytes already exist.
- Publication is revision-checked and verified byte-for-byte on read-back.

## qms-cms-edit-overlay@1

Resource: `DOCUMENT / <name> / qms-cms-edit-overlay`

Owner edits of WordPress-imported content. The imported manifest, indexes and
content resources are never modified. Each entry points at a CMS-owned
`qms-qdn-content@1` resource and keeps the imported identity.

```json
{
  "schema": "qms-cms-edit-overlay@1",
  "version": 1,
  "revision": 3,
  "site_id": "site-fixture",
  "updated_at": "2026-11-06T00:00:00.000Z",
  "published_by": { "address": "Q...", "name": "developer iffi" },
  "entries": [
    {
      "schema": "qms-cms-edit-overlay@1",
      "source_item_id": "wp-42",
      "source_type": "post",
      "source_slug": "imported-title",
      "source_adapter": "wordpress",
      "source_id": 42,
      "source_old_url": "https://old.example/imported-title/",
      "slug": "imported-title",
      "slug_aliases": ["older-imported-slug"],
      "title": "Owner-edited title",
      "excerpt": "Owner-edited excerpt",
      "category_ids": ["cat-news"],
      "tag_ids": ["tag-intro"],
      "author": "Owner",
      "content": {
        "service": "DOCUMENT",
        "name": "developer iffi",
        "identifier": "qms-cms-ov-..."
      },
      "content_hash": "sha256:...",
      "base_source_hash": "sha256:...",
      "base_source_modified_at": "2026-10-20T10:30:00.000Z",
      "source_modified_at": "2026-10-20T10:30:00.000Z",
      "state": "published",
      "conflict_state": "clean",
      "edited_at": "2026-11-06T00:00:00.000Z",
      "edited_by": { "address": "Q...", "name": "developer iffi" }
    }
  ]
}
```

Rules:

- `source_item_id` is the imported catalog id and the stable overlay key.
- `base_source_hash` is the upstream fingerprint the edit was based on. An
  unchanged source applies the edit silently; a changed source sets
  `conflict_state` to `open` until the owner keeps local edits or accepts
  upstream.
- `slug_aliases` preserves old URLs after an explicit published slug change.
- Imported resources are never referenced as write targets. The overlay content
  is a new CMS-owned resource using the same `qms-qdn-content@1` schema.
- Revision-checked upsert; a stale base revision blocks the write.

Native index entries additionally accept `slug_aliases` and `original_slug`
for the published slug-change workflow.

## qms-cms-sections@1

Optional resource `DOCUMENT / <name> / qms-cms-sections`. Assigns posts to user-created pages and hides posts from the home page.

```json
{
  "schema": "qms-cms-sections@1", "version": 1, "revision": 3,
  "site_id": "site", "updated_at": "2026-01-01T00:00:00.000Z",
  "sections": [{ "slug": "files", "post_ids": ["cms-newest", "cms-older"] }],
  "home_hidden_ids": ["cms-older"]
}
```

- `sections[].slug` is a page slug; `post_ids` is the display order (newly assigned posts go first). Imported WordPress post ids and CMS post ids are both valid.
- Missing, unreadable or invalid documents are harmless: the reader logs a warning, every published post stays on the home page and no page shows posts. CMS versions without this feature ignore the resource.
- Publishing uses a revision check (`revision` must not exceed the editor's base revision) and an invalid remote document is never overwritten.

## Attachment resources and the attachment block

Attachments are ordinary QDN resources published in the same batch as the post, never inside the content document:

| Kind | QDN service | Identifier |
| --- | --- | --- |
| audio | `AUDIO` | `qms-cms-att-<first 32 hex of SHA-256>` |
| video | `VIDEO` | `qms-cms-att-<first 32 hex of SHA-256>` |
| text, archive, document | `FILE` | `qms-cms-att-<first 32 hex of SHA-256>` |
| video poster | `IMAGE` | `qms-cms-media-<first 32 hex of SHA-256>` |

Inside `qms-qdn-content@1` HTML an attachment is a block `<div class="qms-attachment qms-attachment--<kind>" data-qms-attachment="1" data-kind data-service data-name data-identifier data-filename data-title [data-mime data-size data-sha256 data-poster]>Title</div>`. The sanitizer keeps these data attributes only on a div whose metadata validates (known kind and service, identifier `[A-Za-z0-9_-]{1,64}`, QDN name, safe file name, denied extensions rejected) and rebuilds it from the validated values; every other `data-*` attribute is stripped. The viewer hydrates the block into a player or download card.

Text colors are class-only spans: `<span class="qms-color qms-color-<red|orange|yellow|green|teal|blue|purple|pink|gray>">`.

## Q-Tube cross-post resources and the video re-key

When Q-Tube is selected, every eligible video attachment is published once under the Q-Tube convention, and the CMS post references that same coordinate:

| Resource | QDN service | Identifier |
| --- | --- | --- |
| First video | `VIDEO` | `qtube_vid_<token>` |
| Additional video | `VIDEO` | `qtube_vid_<token>_1`, `_2`, ... |
| Q-Tube metadata | `DOCUMENT` | `<video identifier>_metadata` with `tag1: qtube_vid_` |

The CMS attachment block is rewritten from the CMS media identifier to the Q-Tube identifier before the single batch is signed, so the bytes are uploaded once. If the same video is already READY under the CMS media identifier, the confirmation dialog shows the file size and the total fee before the extra upload; it never uploads silently.

## SubWire cover contract

`coverImage.src` is bare WebP base64, not a data URL: SubWire renders it as `data:image/webp;base64,<src>`. The editor converts the featured image in the webview canvas, scales it to at most 1600 px, and enforces a 2 MiB raw-byte cap. If conversion is impossible, the dialog reports a clear error and SubWire is not published. A generated cover is used only when the post has no embeddable featured image.

## Cross-post record `qms-cms-crosspost`

Optional DOCUMENT written in the same confirmed batch as the post when the post is announced on Quitter for the first time. Q-Tube and Subwire resources are found by their fixed identifiers and need no record:

```json
{
  "version": 1,
  "siteId": "string",
  "posts": {
    "<post id>": {
      "qtube": ["qtube_vid_<token>_metadata"],
      "subwire": "7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-<token>-v1",
      "quitter": "MhNiRYdzkaP9dz-kX47dT-XrFXaYetyErMdF-<token>-v1",
      "updatedAt": 1763000000000
    }
  }
}
```

- One identifier per site, so retries overwrite the same document.
- A missing or invalid record is treated as empty and never blocks publication.
- Quitter is only created when neither the record nor the deterministic Quitter resource already exists; edits never repeat the announcement.
- The record is informational about submitted resources; the dialog's per-destination result remains the source of truth.

## Local storage scope

Local working state is scoped by the deployment identity (service, name, identifier, site id) **and** the verified owner address. The scoped key shape is `<base>//<service>:<name>:<identifier>:<siteId>:<address>`; no private record is read before the owner identity is verified.

| Base key | Content | Scope today |
| --- | --- | --- |
| `qms-cms-post-drafts` | local post/page drafts | deployment + verified owner address |
| `qms-cms-publish-pending@1` | pending publication records | deployment + verified owner address (scoped Storage view) |
| `qms-cms-settings-draft@1` | site-settings draft | deployment + verified owner address |
| `qms-cms-adoption` | adoption queue | deployment + verified owner address |
| `qms-cms-dataset-cache@2` | public published dataset cache | deployment-bound only; contains no account data |
| `qms-cms-theme@1` | light/dark UI preference | global browser preference, not account data |

Legacy `qms-cms-post-drafts:<siteId>` is never returned as drafts. The admin drafts area shows only its count and a Delete button; no titles or content are shown and no adoption is offered. There is no sessionStorage or IndexedDB usage.

## Resources deliberately not used

- No localStorage-only ownership or settings.
- No second incompatible catalog: the public viewer has one normalized post,
  page, category, tag and search model.
- No direct seed/key/password collection. All writes go through Qortal Hub
  approval.


## Known limitations (CMS 0.8.0-beta.3)

Q-Tube, SubWire and Quitter content is public and permanent. SubWire Markdown drops non-text media. Legacy unscoped drafts are delete-only. The three-artifact gate was not run for this code release; desktop 0.8.0-beta.1 and Publisher artifacts are unchanged.
