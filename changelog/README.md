# Serakki changelog

Each `<ref>.md` is the cumulative, English source for one GitHub Release.
Use the complete release tag as the filename, for example `v0.5.3.md` for
`v0.5.3`. Run `argc release v0.5.3` (optionally `--wait`) from clean `main`.
If the file is missing, the command copies `TEMPLATE.md`, opens `$EDITOR`, and
asks `Y/n` after the editor exits. Cancelling keeps the draft without changing
the version, tagging or publishing. Existing changelogs must already be committed.
For either path, the command writes the ref's version to `package.json` and
`package-lock.json` and commits them together with any new changelog, using the
unchanged changelog text as the commit message. An unchanged retry adds no commit.
The command checks it, creates or verifies and pushes the immutable
tag, and requests the hosted release. Tag pushes alone do not start Release.
GHA checks the file again before building and uses its unchanged contents as
the source release body in `serakki`. Public `serakki-game` Mini notes prepend an
official website download/sharing notice to the same unchanged changelog. Both
release titles are the tag itself; do not repeat the
product name or version as a Markdown headline.

Create it from `TEMPLATE.md` only for an explicitly chosen version.
Record material capability, gameplay semantics, compatibility, delivery, and
data-safety changes; omit implementation-only work.

Keep the audiences distinct:

- **For players:** controls, choices, and observable behavior.
- **Gameplay engine:** supported mechanics, rules, and semantic guarantees.
- **For game authors:** what the Editor can configure, inspect, test, and publish.

A cross-cutting change may appear in more than one section only when each entry
explains a different consequence. The first public release may establish a
complete engine baseline; later releases record only changed capabilities.

Write shipped end state, not commits, PRs, implementation history, refactors,
or presentation-only cleanup. Fold changes into existing prose, delete stale
claims, and remove empty sections and template comments.

Before release, verify gameplay against [`GAME.MD`](../GAME.MD), authoring
against [`CONFIG.md`](../CONFIG.md), and compatibility against
[`VERSION.md`](../VERSION.md). After release, the file is historical; subsequent
work belongs to a new explicitly selected version.
