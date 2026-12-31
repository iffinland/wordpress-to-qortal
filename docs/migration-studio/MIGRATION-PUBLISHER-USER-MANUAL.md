# Migration Publisher user manual

## Publisher 0.8.0-beta.6

This guide describes Publisher **0.8.0-beta.6**, a separate release `publisher-v0.8.0-beta.6`. After a refusal or a partial failure in Hub, the same package can be published again. The owner tested the change in Qortal Hub on 2026-12-31.

In short: load the ZIP, check the summary, press **Publish N items** and approve once in Hub. Confirmation then runs on its own.

Migration Publisher publishes a QMS handoff in Qortal Hub. Hub handles wallet signing and network fee approval; the Publisher never asks for your seed, private key or wallet password.

## 1. Connect and load your package

Open the Q-App in Qortal Hub. The active account is detected automatically. Hub may ask you to grant account access. **Retry connection** is available if access fails. No manual target-name entry is needed: the loaded package supplies the exact registered name and the account card checks its ownership. If you switch accounts, review the account shown and press Publish again.

Choose **Choose ZIP**, or drop the Publisher package exported by Qortal Migration Studio onto the package area. **Use an exported folder instead** opens an alternative folder picker. Select the complete folder containing `handoff.json`.

ZIP and folder imports are limited to 512 MB and 12,000 archive entries. Import processing runs in a worker. The package directory is inspected before decompressed buffers are allocated, then payload hashes and dependencies are validated, including any nested CMS site archive. Do not edit an invalid package to force it through; export a new package from QMS.

## 2. Review the items (optional)

Every item is selected when the package loads. You do not need to open the item list to publish. **Review individual items** opens it. The resource list scrolls inside its own panel. Each row shows a title or file name, content type, readable size and status. **Details** reveals the QDN identity, file path, hash, dependencies, transaction and full status explanation.

Search titles and files or filter by type and status. Filtering does not change the selection. The list renders up to 50 items per page; use its arrow controls for additional pages. **Select all** applies to the entire package, including items hidden by filters. **Clear** removes the whole selection.

Selecting an item also selects its dependencies. Removing a required item removes its dependent items through the whole chain.

## 3. Check existing content

**Check again** only reads QDN. It never publishes or charges a fee. Use it after an earlier upload that is not confirmed yet.

- **Ready:** the package is validated; this item can be considered for publication.
- **Verified:** exact bytes were read back and matched the package hash. A stored result is checked again before a new publish operation.
- **Sent to Hub:** an upload/signing request has started. Keep the page open.
- **Awaiting confirmation:** sent, but the network has not confirmed it yet. This is normal for a few minutes. **Check again** does not re-upload.
- **Needs attention:** expand Details for the cause and next action.
- **Not published:** you declined in Hub, or Hub refused for another reason, such as too little QORT. Details shows Hub's own message. Nothing was uploaded or paid; press Publish to try again.

A node reporting missing or downloading data is not proof that a resource is new. The Publisher waits for an exact check rather than treating that condition as permission to overwrite it.

When items already exist on QDN with different content, the publish card says how many and offers **Replace and publish**. **Replace existing content** under **Advanced options** does the same. Equal file size alone is never a verified match.

## 4. Publish and follow progress

The publish card shows the site name, the number of items to publish, their size, the fee and the number of approvals Hub will ask for. The fee is the node's network fee per item times the number of items. If the node cannot be reached, the package estimate is shown instead. Hub shows the authoritative fee before you sign.

Press **Publish N items**. The Publisher then:

1. Checks QDN with one search for the site's name. Items that are not listed are new. Only items that already exist are read and compared, four at a time.
2. Sends every item that needs publishing to Hub in **one request**, in dependency order: media, content, indexes, the site manifest, and the site last. A site of up to 200 items needs one approval. A larger site is split into groups of 200; Hub asks once per group, and the groups follow each other without waiting.
   The website itself is listed on Qortal with the title, description, category and tags from QMS. A package made by a Desktop older than 0.8.0-beta.14 has no category or tags; its title and description come from the website's configuration.
3. Shows **Published** as soon as Hub has accepted the items, then confirms each item on QDN in the background (**Confirming on QDN · 37 of 51**). It reads each item back and compares it with the package hash. Confirmation never uploads anything again.

Items do not wait for each other: QDN references use fixed service, name and identifier values, so a page can point to an image before the image is confirmed. A visitor in the first minute may see some items load a moment later.

If you decline in Hub, or Hub refuses, nothing is uploaded and Hub's reason is shown. Press Publish to try again.

If Hub reports that it could not publish some items, they are not resent automatically. **Check again** looks for them among your account's transactions on the node. Items that never got there can be published again: 10 minutes after Hub's report, or 2 hours after an upload that ended without an answer. The wait makes sure that you do not pay twice. If confirmation takes longer than 15 minutes, the Publisher says so; use **Check again** later. Items that reached the network are not uploaded twice, and repeated clicks or a reload do not resend them.

When everything is confirmed, the button shows **Everything is published**.

## 5. Save the receipt and finish in QMS

**Save receipt** exports the JSON for Qortal Migration Studio. The receipt records outcomes and separate submission/verification timestamps. Return to QMS, import it and run QMS's independent exact QDN verification. A Publisher receipt reports its observations; it is not a substitute for independent verification.

**Recent sessions** lists local progress. Load the same ZIP in the same Hub profile to restore it. A different manifest using the same recorded handoff ID is rejected. Nothing uploads automatically when a session is restored.

If local recovery storage is unavailable, keep the page open and save the receipt before leaving. The app shows a persistent warning in that case.

## Validation and runtime acceptance

The owner tested 0.8.0-beta.3 in Qortal Hub on 2026-12-11: a 51-item package was published with one approval and confirmed in full. Automated checks cover publication behavior and the built app/import worker with a simulated Qortal bridge. For deployment checks, confirm the account card, the single approval, background confirmation, **Check again** and receipt import in your Hub.
