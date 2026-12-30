---
name: release
description: Cut a Lodelock release and pin it on jointlc.org. Bumps the version, writes the CHANGELOG entry, opens the release pull request, tags the merge, then opens the jointlc pin pull request. Use when the user says release, cut a release, ship a version, or types /release.
---

# Release Lodelock

A release takes two repos and three steps. Stop and ask before each merge. Never merge a pull request yourself.

## 1. The release pull request (this repo)

1. Fetch. Start from `origin/main`. Confirm every fix to ship is already merged.
2. Pick the version. A fix is a patch bump. A new feature is a minor bump. Ask if unsure.
3. Pick the name: a short phrase in brackets, such as `(the intake reads fix)`. Ask the user to confirm it.
4. Create branch `release/v<version>`.
5. Run `npm version <version> --no-git-tag-version`. This updates `package.json` and `package-lock.json`.
6. Add a section at the top of `CHANGELOG.md`, under `# Changelog`:
   - Heading `## <version> (<name>)`.
   - One bullet per change, with a bold label, in plain words, from the merged pull requests since the last tag (`git log v<last>..origin/main --merges`).
   - If a change adds a migration, name it and say `Apply it with \`wrangler d1 migrations apply\``.
7. Run the four checks from CLAUDE.md. Stop if any fails.
8. Commit `chore(release): <version> (<name>)`. Push. Open a pull request with the same title.

## 2. Tag (after the user merges)

1. Fetch. Find the merge commit on `origin/main`.
2. Tag it: `git tag -a v<version> <merge-sha> -m "Lodelock <version> (<name>)"`, then `git push origin v<version>`.
3. Publish a GitHub release: `gh release create v<version> --title "<version> (<name>)" --notes "<the CHANGELOG section>"`.

## 3. The pin pull request (jointlc repo)

The jointlc repo is `C:/Projects/lc-lodelock` (GitHub `Mark-lichman/jointlc`). It is a worktree, and `main` is checked out elsewhere, so branch from `origin/main`.

1. `git fetch`, then `git switch -c lodelock-v<version> origin/main`.
2. Set `"ref": "v<version>"` in `lodelock.json`.
3. Run `node lodelock.cjs`, `npm test` and `npm run build`. Stop if any fails.
4. Commit `Pin Lodelock v<version> (<name>)`. Push. Open a pull request with the same title.
5. Tell the user what remains for them after the merge:
   - If the release added a migration: `npx wrangler d1 migrations apply lodelock --remote` in the jointlc repo.
   - Then `npm run deploy`.

## Report

End with the links to the release pull request, the GitHub release and the pin pull request, plus any manual step still open.
