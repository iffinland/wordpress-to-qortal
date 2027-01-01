# Generic CMS 0.9.0-beta.11 — follows Hub's theme and Back button

CMS **0.9.0-beta.11** is an independent Q-App ZIP release. Desktop **0.8.0-beta.15** stays in bundle `v0.8.0-beta.14` and Publisher **0.8.0-beta.6** in `publisher-v0.8.0-beta.6`. They are not rebuilt or uploaded. Desktop still embeds CMS 0.9.0-beta.9 for new sites; update those sites with this ZIP.

- **Fixed: signing in no longer gives up too early.** Owner detection, likes and comments stopped after 60 seconds while the question in Hub was still open. They now wait up to 5 minutes, and Hub asks only once.
- **Fixed: links to Qortal names with a space** open in Hub.
- **Back button of Hub:** opens the previous page of the site without loading the whole site again. If the editor or the settings have unsaved changes, the site asks first.
- **Theme of Hub:** when you change the theme in Hub, the site changes at once. The **system** choice on the site means the theme of Hub inside Hub.

The owner tested this exact ZIP in Qortal Hub; the test passed on 2027-01-01. Qortal GO was not tested. The candidate also passed 700 CMS tests, TypeScript and the build checks. Version 0.9.0-beta.10 was a test build and was not published.

Known limits: likes and comments do not work when Hub uses a node on another computer over plain http, and the site does not follow the language of Hub.

Download `qortal-migration-generic-cms-v0.9.0-beta.11.zip` and verify its entry in `SHA256SUMS`.

- Size: **994,164 bytes**.
- SHA-256: `5470f5924f55340718ddd9eabd7da4f9eea9d95aa290c1511e685dee83d8d6df`.
- The release process rejects a build that differs from this hash.

Publish the new ZIP under the same Qortal name, service and identifier. No new import is needed and the site's content is kept. This release does not sign or publish anything on QDN.
