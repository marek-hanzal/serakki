# Serakki changelog

The public website uses root [`CHANGELOG.md`](../CHANGELOG.md) at `/changelog`.
Keep it short and player-facing, newest first. Select substantial new content,
mechanics and tools: explain what readers can now discover, try or create.
Use the detailed versioned release records to select what made each release matter.
Preserve discovery: announce new content without revealing hidden places,
puzzle solutions, story, endings or the consequences of choices. Select only
the strongest updates; `Latest` has no required length or number of entries.
Include a fix when its concrete effect matters to them; never fill space with
generic performance improvements, bug fixes or routine maintenance.
Translate technical changes into plain language; omit implementation logs,
marketing copy, roadmap and timeline milestones. Keep any pre-release history
brief and focused on capabilities. Date each version with its month or broad
period. `Latest` collects current development without
requiring a release number. Use `##` headings; the page supplies its own `Changelog` h1.
Versioned files below remain the detailed, historical release records.

Each `<ref>.md` is the cumulative, English source for one release. Use the complete
tag as its filename, for example `v0.5.3.md`. Run
`argc release 0.5.3` from clean
`main` on an Apple Silicon Mac. If the file is missing, the command copies
`TEMPLATE.md`, opens `$EDITOR` and asks `Y/n`. Cancellation retains that draft
without version/tag changes. Existing changelogs must already be committed.

Release writes package/lock versions and every tracked project's Serakki writer
stamp, then commits those files and the changelog using its unchanged text. An
unchanged retry adds no commit. It creates or verifies the local immutable tag,
then builds all four primary Serakki/Mini installers into `.out/release/`. It
previews and uploads the same Mini payloads to Steam `test` by default, or to
`default` with `--live`, with the version and
source SHA attached to the build description. Its success means both the complete
artifact set and that Mini delivery succeeded. Failed builds or uploads retain
the local commit/tag for retry. The command performs no push, Actions dispatch,
Store publication, Coming Soon, Valve review or the initial game release; full
Serakki Steam delivery stays separate. Live delivery requires local publisher
credentials, requests any Valve mobile confirmation and verifies the exact new
BuildID on `default` before success. See the
[release flow](../wiki/_internal/engineering/development.md#release) for SDK/login setup and evidence limits.
Do not repeat the product name/version as a Markdown headline.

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

Before release, verify gameplay against [`GAME.MD`](../wiki/_internal/engine/game.md), authoring
against [`CONFIG.md`](../wiki/_internal/engine/config.md), and compatibility against
[`VERSION.md`](../wiki/_internal/engineering/version.md). After release, the file is historical; subsequent
work belongs to a new explicitly selected version.
