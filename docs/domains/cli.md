# Product CLI

[`@cli`](../../@cli/README.md) is the standalone Node application for game build/validation, bundling, project stamping, replay, diagnostics slicing and Studio resource commands. Studio owns the compiler and authoring operations it calls; Game owns runtime contracts. CLI, Studio and Game run separate processes with their own engine instances. `--help` on each command owns arguments and per-command behavior.

## Cross-owner rules

- Build writes the playable directory ([version.md](../engineering/version.md#playable-directory)) and never stamps `project.json` implicitly; `project stamp` changes only the `serakki` field, under the Studio project lock with atomic publication.
- `game bundle` owns bundle publication and artifact verification into a new destination; [game-catalog](game-catalog.md) owns slot admission.
- When a Studio is running, `studio import` and `studio play` go through its local API (advertised in `~/.serakki-studio/runtime.json`, removed on normal shutdown) so the open project's [single writer](studio-project.md#one-writer-and-external-edits) stays in charge. A failed dispatched import is reported without retry or standalone fallback, since it may already have committed. `studio play` rows follow the [Studio command contract](studio-command.md).
- `game replay` runs the shared native execution owner without touching installed saves or media. Incident files are read under the publication protocol owned by [`GameIncidentFiles`](../../@game/src/game-incident/constant/GameIncidentFiles.ts).

## Distribution

- Build tasks ([development.md](../engineering/development.md#application-builds)) produce standalone pkg SEA executables with the image worker, codecs and matching Node-API image; no installed Node is needed.
- Studio ships the matching executable in `resources/cli/` outside ASAR; Game never ships CLI. Game and Web invoke `compile` and `run` as build tooling.
- On macOS, Studio Settings copies it to `~/.local/bin/serakki-cli`: an exact current copy is owned, different bytes need explicit Replace, and removal accepts only exact current bytes. There is no symlink, shell launcher, receipt, updater or Windows PATH/registry automation.
