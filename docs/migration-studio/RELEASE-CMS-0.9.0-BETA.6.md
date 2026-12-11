# Generic CMS 0.9.0-beta.6 — WordPress-style administration and coauthors

CMS **0.9.0-beta.6** is the owner runtime-accepted RC.1 ZIP renamed for public download, with identical bytes. Desktop **0.8.0-beta.6** and Publisher **0.8.0-beta.2** remain unchanged; neither package is rebuilt or uploaded. They stay available in bundle `v0.8.0-beta.5`.

- Administration opens in its own full-screen workspace laid out like the WordPress admin: a top toolbar with "+ New", "View site" and the update check, a collapsible side menu, and a Dashboard with At a Glance, Activity, Catalog status and Your account.
- Posts and Pages are list tables with views (All, Published, Local drafts, CMS-authored, Imported), search, bulk delete of local drafts and Edit, Delete and View row actions. The classic two-column edit screen has Publish, Categories, Tags, Sections, Featured image and Attributes boxes.
- Categories and Tags: an add form and a term table. Every term can be edited (name and slug) and deleted. Imported terms change through owner overrides in the site's CMS index, so the imported QDN resources stay as published; a deleted imported term can be restored from the Hidden view.
- Media Library: grid with type filter, search and uploads, plus an attachment details dialog to edit the title and alternative text, copy the URL, or delete the file from the library. The Deleted view restores it. Uploaded files stay in the library after a reload.
- Galleries: a list table with Edit, Delete and View, and a two-column gallery edit screen.
- Appearance → Menus is its own screen; General settings keep identity, template and colors.
- Coauthors: the owner adds or removes coauthors on the Users screen (`qms-cms-coauthors`). A coauthor signs in with their own Qortal name, edits the site's content, and publishes under that name. On their Publisher imports screen a coauthor connects their own Migration Publisher catalogs (`qms-cms-imports`). The site merges the content of every active coauthor.
- Catalog loading: the catalog appears in stages, reads are shared and run in parallel, and a repeat visit shows the last catalog at once.

Owner runtime test passed on 2026-12-11. Validation of the candidate: 559 CMS tests, TypeScript, the build with its bundle checks (including no site-specific names) and two identical builds of the ZIP. Publication verifies the accepted hash and the public download.

Download `qortal-migration-generic-cms-v0.9.0-beta.6.zip` and verify `SHA256SUMS`.

Accepted SHA-256: `2d3b1fe1137bbd82deac699484aed58aa599fb013779dcd190709eb75d4c3818`.

Update only the CMS under the existing Qortal name and identifier; no reimport is needed and the site's content is kept. New fields in the CMS index (`overrides`, `media`) are optional, and older CMS versions ignore them. See [CMS-SCHEMAS.md](CMS-SCHEMAS.md) for the overrides and the coauthor documents. No QDN registry publication is part of this GitHub delivery.
