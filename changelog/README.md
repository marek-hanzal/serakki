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
tag as its filename, for example `v0.5.3.md`. Create it manually from
[`TEMPLATE.md`](TEMPLATE.md) only for an explicitly chosen version, and commit the
finished text with that release. Do not repeat the product name/version as a
Markdown headline.

Current module build tasks produce local artifacts; they do not prepare versions,
commit, tag or upload to Steam. Release automation is not restored. The
[release preparation contract](../wiki/_internal/engineering/development.md#release-preparation)
owns the remaining delivery steps and evidence limits.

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
