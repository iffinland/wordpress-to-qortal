# Migration Publisher 0.8.0-beta.3 — one-approval publishing

Publisher **0.8.0-beta.3** is an independent Q-App ZIP release. Desktop **0.8.0-beta.6** stays in bundle `v0.8.0-beta.5`, and Generic CMS **0.9.0-beta.6** stays at `cms-v0.9.0-beta.6`. Neither the DEB nor the CMS is rebuilt or uploaded.

Publishing a site is now one click and one approval in Hub.

- **One approval.** Every item that needs publishing goes to Hub in one request, in dependency order: media, content, indexes, the site manifest, and the site last. Up to 200 items share one approval. Larger sites are split into groups of 200 that follow each other without waiting.
- **No waiting between items.** Earlier versions sent one dependency layer per Hub request and waited for chain confirmation and a hash read-back before the next layer. A 51-item site needed 4–5 approvals, minutes of waiting between them, and often stopped at a pause screen. QDN references use fixed service, name and identifier values, so items do not need to wait for each other.
- **Fast check before upload.** One QDN search per site name replaces one status call per item. Only items that already exist are read and compared, four at a time. If the search is unavailable, the Publisher checks every item, still four at a time.
- **Confirmation in the background.** After Hub accepts the items the screen shows **Published**, then **Confirming on QDN · X of N**, in parallel and without pauses. Confirmation only reads QDN; it never uploads again.
- **Simple screen.** The publish card shows the site name, the items to publish, size, fee (network fee per item × items) and the number of Hub approvals. One **Publish N items** button; **Everything is published** when nothing is left. Changed items on QDN get a clear **Replace and publish** prompt. The item list and the options are optional sections.
- Protection kept: the state is saved before every Hub call, unconfirmed items are never resent, a declined request uploads nothing, and every item is still verified against its package hash.

The owner tested it in Qortal Hub on 2026-12-11: a 51-item, 1.3 MB package was published with one approval and confirmed in full. The release ZIP is built from the release commit: Publisher code as in commit `7823bc6`, with the version set to 0.8.0-beta.3. The only code change after the tested build: the Publish button is disabled when nothing is left to publish.

Download `qortal-migration-publisher-v0.8.0-beta.3.zip` and verify its entry in `SHA256SUMS`.

- Size: **86,327 bytes**.
- SHA-256: `2f81bcfb4d7f9aa0843db567170d6658914de99652bc42c0c8fe70c4b96995d6`.
- Two builds of the ZIP are byte-identical. The release process rejects a build that differs from this hash.
- Validation: the full test suite (625 tests, including 25 Publisher workflow and production-DOM tests), TypeScript, the Vite build and the bundle inspection.

Update the Publisher by publishing the new ZIP as an APP under the same Qortal name. Existing handoff ZIPs from Desktop and the receipt format are unchanged. No QDN registry resource is signed or published by this release.
