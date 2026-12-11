# Generic CMS 0.9.0-beta.7 — newest catalog shown when a name has several

CMS **0.9.0-beta.7** is the owner runtime-accepted RC.1 ZIP renamed for public download, with identical bytes. Desktop **0.8.0-beta.7** and Publisher **0.8.0-beta.3** remain unchanged; neither package is rebuilt or uploaded. They stay available in bundle `v0.8.0-beta.6`, and Desktop 0.8.0-beta.7 still embeds CMS 0.9.0-beta.6 for new sites.

- A Qortal name can hold more than one imported catalog, for example after a second import from WordPress. Earlier versions treated that as ambiguous and showed "No CMS catalog manifest could be read" with an empty list. The site now shows the newest readable catalog.
- The owner sees a notice with the number of catalogs found and the date of the one shown. To show another catalog, choose it in Admin → Content connection. A saved content connection still takes precedence.
- If some catalogs cannot be read yet, the newest readable one is shown; if none can be read, the site asks to refresh when QDN finishes loading.
- A name with no connected catalog shows a plain message instead of an empty list of tried manifests.

Owner runtime test passed on 2026-12-11. Validation of the candidate: 560 CMS tests, TypeScript, the build with its bundle checks (including no site-specific names) and two identical builds of the ZIP. Publication verifies the accepted hash and the public download.

Download `qortal-migration-generic-cms-v0.9.0-beta.7.zip` and verify `SHA256SUMS`.

Accepted SHA-256: `34fc15279dab3b700fd676d33b6b080864ff9b704f2a4c6d62881c3536c01a31`.

Update only the CMS under the existing Qortal name and identifier; no reimport is needed and the site's content is kept. No QDN registry publication is part of this GitHub delivery.
