# Serakki changelog

Each `<ref>.md` is the cumulative, English source for one release. Use the complete
tag as its filename, for example `v0.5.3.md`. Run `argc release 0.5.3` from clean
`main` on an Apple Silicon Mac. If the file is missing, the command copies
`TEMPLATE.md`, opens `$EDITOR` and asks `Y/n`. Cancellation retains that draft
without version/tag changes. Existing changelogs must already be committed.

Release writes package/lock versions and every tracked project's Serakki writer
stamp, then commits those files and the changelog using its unchanged text. An
unchanged retry adds no commit. It creates or verifies the local immutable tag,
then builds all ten primary Serakki/Mini installers and archives into `.out/release/`.
The command performs no push, Actions dispatch or remote publication. Its success
means the complete artifact set is ready; failed builds retain the local commit/tag
for retry. Do not repeat the product name/version as a Markdown headline.

Create it from `TEMPLATE.md` only for an explicitly chosen version.
Record material capability, gameplay semantics, compatibility, delivery, and
data-safety changes; omit implementation-only work.

Keep the audiences distinct:

- **For players:** controls, choices, and observable behavior.
- **Gameplay engine:** supported mechanics, rules, and semantic guarantees.
- **For game authors:** what the Studio can configure, inspect, test, and publish.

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
