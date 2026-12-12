# AGENTS.md — QMS repository instructions

This repository is the canonical source for Qortal Migration Studio (QMS):
Desktop, Migration Publisher and the Generic CMS template.

## Workspace

- Owner workspace root: `/home/iffi/ARENDUS-dAPPs/0.-DEVELOPMENT/` (formerly `~/arendus/`).
- Owner rules and authorization: `/home/iffi/ARENDUS-dAPPs/0.-DEVELOPMENT/Claude/CLAUDE.md`.
- Reports and QDN spend log: `/home/iffi/ARENDUS-dAPPs/0.-DEVELOPMENT/reports/`.

## Canonical scope

- Desktop: `desktop/`, engine in `lib/engine/`.
- Migration Publisher: `viewer/` (Q-App).
- Generic CMS: `templates/generic-cms/` (independent Vite/React package).
- Release tooling: `scripts/release/`, descriptors in `qms-release.json`.
- Active documentation: `README.md`, `QUICKSTART.md`, `CHANGELOG.md`, `docs/migration-studio/`.
- `corbettreport/` and the legacy CLI are historical; do not treat them as the active product unless the task explicitly targets them.

## Versioning

- Components are versioned independently: `desktop`, `publisher`, `cms`.
- A bundle release does not force unchanged components to a new version.
- Use `node scripts/qms-release.mjs show|check|sync|set-component|set-bundle`; never hand-edit one version marker in isolation.
- Release identity is `qms-release.json` (`version`, `releaseTag`, `releaseNotes`).

## Git and remote verification

- Work on a branch; never force-push. Local commits are allowed; push, releases and tags need a separate, explicit owner instruction (`/home/iffi/ARENDUS-dAPPs/0.-DEVELOPMENT/Claude/CLAUDE.md` section 2).
- Fetch and verify `origin/main` before integration.
- After pushing, read back `git ls-remote origin refs/heads/main` and confirm the SHA.
- Preserve owner changes and unrelated work.

## Worktree lifecycle (enforced)

Temporary development worktrees are cleaned automatically only through
`scripts/worktree/lifecycle.mjs`. The executable rules are documented in
`docs/migration-studio/WORKTREE-LIFECYCLE.md`.

- When a task creates a worktree, register ownership from inside it:
  `npm run worktree:register -- --task <task-id>`.
- After the integration commit is on GitHub and its SHA is read back, release it:
  `npm run worktree:release`.
- Finish every development task with
  `npm run worktree:complete -- --expected-sha <remote-main-sha>` from the
  canonical worktree. A blocked run exits 3; report the blocker, do not claim
  full cleanup.
- Cleanup uses `git worktree remove` without `--force`, and local branches are
  deleted only after an explicit ancestor check against the verified remote
  commit. Remote branches are never deleted by the tool.
- Never auto-delete a worktree without an ownership record, a dirty worktree, a
  worktree with unmerged commits, an active task worktree, the primary
  worktree, the main worktree or a locked worktree.
- The completion report must state the remote commit SHA, the worktree cleanup
  status (`CLEANED` / `RETAINED` / `BLOCKED` / `NOT_APPLICABLE`), the reason, and
  the final worktree count.

## Build, test and packaging

- Follow `docs/migration-studio/RELEASE-WORKFLOW.md` and `RELEASE-DELIVERY-CHECKLIST.md`.
- Run focused tests for the changed component; do not substitute a build for functional verification.
- Reuse byte-identical unchanged artifacts where the release workflow permits it.
- Mandatory gates: `release:gate`, `release:verify`, `release:readme-links` and the docs consistency check.
- Never weaken or bypass a failing gate.

## Documentation synchronization

- A release is incomplete until `CHANGELOG.md`, `README.md`, `QUICKSTART.md`, release notes and active install docs agree on the current component versions and release tag.
- `npm run docs:verify` enforces active-instruction consistency. Historical examples must be explicitly labeled historical.
- Update the Generic CMS user manual when its UI changes.

## GitHub releases

- Releases must be GitHub-downloadable and hash-verifiable.
- Do not overwrite existing releases, tags or assets.
- Verify public URLs, sizes and SHA-256 after upload.

## QDN update registry

- Identity: `DOCUMENT / QortalMigrationStudio / qms-update-registry`, schema `qms-update-registry@1` (owner decision 2026-12-12). Until bundle v0.8.0-beta.11 the name was `developer iffi`; the first release with the new name is also announced once under the old one (docs/migration-studio/UPDATE-REGISTRY.md).
- Never invent a second registry. Read the published registry before generating the next sequence.
- Generated handoffs are owner-approval artifacts. Publishing to QDN and signing transactions are allowed only within the owner authorization in `/home/iffi/ARENDUS-dAPPs/0.-DEVELOPMENT/Claude/CLAUDE.md` section 2 (scope, spend limit, write log in `/home/iffi/ARENDUS-dAPPs/0.-DEVELOPMENT/reports/qdn-writes.md`); never modify Qortal settings.
- Advertise only versions backed by verified GitHub release artifacts.

## Owner approval and completion

- Irreversible actions, QDN writes and releases require explicit task authorization.
- Report completion only after the remote SHA, artifacts, checksums and focused checks are verified.
- Final evidence must include changed files, commands/tests run, remote SHA, worktree lifecycle status and any unresolved blocker.
- Run `npm run test:worktree` when the lifecycle mechanism changes and include
  `npm run worktree:complete -- --expected-sha <sha>` output in the task summary.
