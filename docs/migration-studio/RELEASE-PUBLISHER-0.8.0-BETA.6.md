# Migration Publisher 0.8.0-beta.6 — publish again after a refusal in Hub

Publisher **0.8.0-beta.6** is an independent Q-App ZIP release. Desktop **0.8.0-beta.15** and Generic CMS **0.9.0-beta.9** stay in bundle `v0.8.0-beta.14`. They are not rebuilt or uploaded.

- **Fixed: a refusal in Hub no longer blocks the package.** When you declined in Hub, or Hub refused for another reason such as too little QORT, the items stayed "Awaiting confirmation" and the same package could not be published again. Hub's reason is now shown, in the language of your Hub, and you can press Publish again.
- **Fixed: failed items can be sent again.** In a large site Hub may fail to publish some of the items. **Check again** now looks for them among your account's transactions on the node. Items that never got there can be published again: 10 minutes after Hub's report, or 2 hours after an upload that ended without an answer. The wait makes sure that you do not pay twice.
- **Large sites** are no longer cut off after one hour.

If an older version left a package at "Awaiting confirmation", load the same ZIP in the new version and press **Check again**.

The owner tested the change in Qortal Hub on 2026-12-31 with a build of the same code. The release ZIP differs from that build only in the version number.

Download `qortal-migration-publisher-v0.8.0-beta.6.zip` and verify its entry in `SHA256SUMS`.

- Size: **89,878 bytes**.
- SHA-256: `495202e38b0a1cedcec1697ef3fc6b634f39850ff8caa8d6ad29e16d13591707`.
- The release process rejects a build that differs from this hash.

Update the Publisher by publishing the new ZIP as an APP under the same Qortal name. Existing packages from Desktop and the receipt format are unchanged. This release does not sign or publish anything on QDN.
