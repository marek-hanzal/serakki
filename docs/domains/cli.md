# Product CLI

[`@cli`](../../@cli/README.md) is the standalone Node application for game build/validation, bundling, project stamping, pack optimization and Studio resource commands. Studio owns the compiler and authoring operations it calls; Game owns runtime contracts. CLI, Studio and Game run separate processes with their own engine instances. `--help` on each command owns arguments and per-command behavior.

## Cross-owner rules

- Build writes the playable directory ([version.md](../engineering/version.md#playable-directory)) and never stamps `project.json` implicitly; `project stamp` changes only the `serakki` field, under the Studio project lock with atomic publication.
- `project optimize` opens each portable project through Studio's native repository in a private catalog and applies [Optimize](studio-project.md#media-and-build) to every Artwork and Image, persisting through the same Studio project lock and snapshot writer.
- `project stamp` and `project optimize` are [external edits](studio-project.md#one-writer-and-external-edits).
- `game bundle` owns bundle publication and artifact verification into a new destination; [game-catalog](game-catalog.md) owns slot admission.
- When a Studio is running, `studio import` and `studio play` go through its local API (advertised in `~/.serakki-studio/runtime.json`, removed on normal shutdown) so the open project's [single writer](studio-project.md#one-writer-and-external-edits) stays in charge. A failed dispatched import is reported without retry or standalone fallback, since it may already have committed. `studio play` rows follow the [Studio command contract](studio-command.md#jsonl-playback) and it prints the same [compact JSON receipt](../../@studio/src/studio-command/fn/readBoardCommandReceiptFn.ts) as MCP `board_command`.

## Distribution

- Build tasks ([development.md](../engineering/development.md#application-builds)) produce standalone pkg SEA executables with the image worker, codecs and matching Node-API image; no installed Node is needed.
- Studio ships the matching executable in `resources/cli/` outside ASAR; Game never ships CLI. Game and Web invoke `compile` and `run` as build tooling.
- Neither app installs the CLI into `PATH` or shell completion; users run the shipped executable directly or through their own alias.
