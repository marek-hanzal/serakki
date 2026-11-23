# Serakki technical docs

Domain maps and the concept → owner index. Which document to read for which task is listed in [AGENTS.md](../AGENTS.md). Nothing here is published; `wiki/` holds the public guide.

## Domain maps

Dense ownership islands and module internals in [`domains/`](domains). A map names the exact layer and operation of each edge: **behavior** (executes a function, Effect, service, Atom or component), **contract** (composes a runtime schema, error or constant) or **type** (erased shape). Directory names imply no direction; a schema back edge is not runtime behavior.

- [engine](domains/engine.md): C++ World, transactions, scheduling, SKB3 ([spec](skb3.md)).
- [engine-worker](domains/engine-worker.md): native/WASM hosting and SKB3 on the TypeScript side.
- [game-worker](domains/game-worker.md): Worker protocol, pacing, pause, save settlement.
- [production](domains/production.md): recipes, input payment, Jobs, Outcomes.
- [game-scene](domains/game-scene.md): Board scene, tile presentation, rendering, interaction.
- [game-onboarding](domains/game-onboarding.md): tutorial, practice Boards, authored letter.
- [game-catalog](domains/game-catalog.md): bundled packs, catalog, backend admission.
- [studio-project](domains/studio-project.md): project repository, layout, Build, Export.
- [studio-command](domains/studio-command.md): Board command contract for MCP and CLI.
- [studio-control](domains/studio-control.md): shared Studio fields, forms, selection.
- [authoring-mcp](domains/authoring-mcp.md): MCP tools, transport, lifecycle.
- [image-processing](domains/image-processing.md): Studio image and audio CPU work.
- [cli](domains/cli.md): product CLI commands, distribution.
- [steam](domains/steam.md): Steam identity, overlay, storage and Cloud.
- [web](domains/web.md): website build and landing.

## Concept → owner

Every other domain is found with `ls @game/src`, `ls @studio/src` or `ls @web/src`; directory names are self-describing. This index lists only owners a name does not reveal.

| Concept | Owner |
| --- | --- |
| Production execution, payment, Jobs | C++ [`production::start`](../@engine/src/production/fn/start.hpp), [`outcome::apply`](../@engine/src/outcome/fn/apply.hpp) |
| Move, contact and Drop decisions | C++ [Move](../@engine/src/move/fn/execute.hpp), [Contact](../@engine/src/contact/fn/apply.hpp) and [Drop](../@engine/src/drop/fn/classify.hpp) |
| Detail, Line and Board projections | C++ [Detail](../@engine/src/detail-view/fn/build.hpp) and [Board](../@engine/src/board-view/fn/build.hpp) |
| Fixed-step simulation | C++ [`simulation::advance`](../@engine/src/simulation/fn/advance.hpp) |
| Save codec and slot storage | [`game-persistence`](../@game/src/game-persistence/fx/createFilesystemGameSaveFilesFx.ts) |
| Autosave timer and save settlement | [`createEngineWorkerExecutionFx`](../@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts); interval set by [`createGameFx`](../@game/src/installed-game/fx/createGameFx.ts) |
| Application version, writer stamp | [`release`](../@game/src/release/constant/SerakkiAppVersion.ts) |
| Window title, edition identity | Game [`SerakkiWindowTitle`](../@game/src/edition/constant/SerakkiWindowTitle.ts); Studio passes its title to Game's [`createMainWindowFx`](../@game/main/createMainWindowFx.ts) from [`electronMainFx`](../@studio/main/electronMainFx.ts) and [`bootstrapRendererFx`](../@studio/src/renderer/fx/bootstrapRendererFx.ts) |
| Game/Mini edition | [`edition`](../@game/src/edition/constant/SerakkiBuild.ts) |
| Data roots, `--data` | [`data`](../@game/src/data/fn/createSerakkiUserDataPathsFn.ts) |
| Preferences | Game `settings`: one owner [`createPreferencesFx`](../@game/src/settings/fx/createPreferencesFx.ts), transport [`createHttpPreferencesFx`](../@game/src/settings/fx/createHttpPreferencesFx.ts) and Settings model [`useSettingsModel`](../@game/src/settings/ui/useSettingsModel.ts) for every app's [`PreferencesSchema`](../@game/src/settings/schema/PreferencesSchema.ts); Game's player [`PlayerPreferencesSchema`](../@game/src/settings/schema/PlayerPreferencesSchema.ts) extends it; Studio adds [`SettingsGeneral`](../@studio/src/settings/ui/SettingsGeneral.tsx) |
| Logs and support export | [`diagnostics`](../@game/src/diagnostics/constant/DiagnosticLogFiles.ts) |
| Effect Cause classification: isolated failure, recovery, promotion | [`effect-cause`](../@game/src/effect-cause/fx/recoverExactCauseFailureFx.ts) |
| Game session start/end log records | [`installGameSessionDiagnosticsFx`](../@game/src/playable-game/fx/installGameSessionDiagnosticsFx.ts) |
| Player UI language | [`game-language`](../@game/src/game-language/atom/GameLanguageAtom.ts) |
| Authored content translations | `pack-translation` in [Game](../@game/src/pack-translation/schema/PackTranslationsSchema.ts) and [Studio](../@studio/src/pack-translation/fn/exportPackTranslationsFn.ts) |
| Package route parameters | [`PackageRouteParamsSchema`](../@game/src/routing/schema/PackageRouteParamsSchema.ts) |
| Save/package filename encoding | [`encodeGameProjectFileStemFn`](../@game/src/game-directory/fn/encodeGameProjectFileStemFn.ts) |
| Media HTTP delivery | [`resource-delivery`](../@game/src/resource-delivery/fx/serveResourceFx.ts) |
| Studio resource URLs | [`ProjectResourceUrls`](../@studio/src/project-resource/service/ProjectResourceUrls.ts) |
| Compiled pack schema and admission | [`game-pack`](../@game/src/game-pack/schema/GamePackSchema.ts) |
| Directory reading and verification | [`game-directory`](../@game/src/game-directory/fx/readGameDirectoryFx.ts) |
| Project compile and Build | [`game-config-compiler`](../@studio/src/game-config-compiler/fx/compileGameDirectoryFx.ts), [`game-build`](../@studio/src/game-build/fx/buildGameDirectoryFx.ts) |
| Studio project repository | [`ProjectRepository`](../@studio/src/project-authoring/service/ProjectRepository.ts) |
| Studio project route and its Web mount | [`$projectId`](../@studio/src/@routes/_app/studio/$projectId.tsx) route (params, loader, Board sync) with its [`StudioProjectRoute`](../@studio/src/authoring-shell/ui/StudioProjectRoute.tsx) component; Web mount: [web](domains/web.md#runtime-invariants) |
| Native IPC and window | [`@game/main`](../@game/main/electronMainFx.ts), [`@game/contract`](../@game/contract/SerakkiElectronApi.ts) |
| Local backend core and admission | [`LocalBackend`](../@game/src/server/service/LocalBackend.ts), [`localApplicationMiddleware`](../@game/src/server/middleware/localApplicationMiddleware.ts); app extensions [`GameLocalBackend`](../@game/src/server/service/GameLocalBackend.ts), [`StudioLocalBackend`](../@studio/src/server/service/StudioLocalBackend.ts) |
| Brand identity and palette | [`serakki-brand`](../@game/src/serakki-brand/constant/serakkiIdentity.ts) |
| MCP knowledge topics | [`docs/mcp`](mcp/overview.md) via [`KnowledgeCatalog`](../@studio/src/authoring-mcp/constant/KnowledgeCatalog.ts) |
| Benchmarks | [Engine benchmark](engineering/development.md#engine-benchmark), [`benchmark/results.tsv`](../benchmark/results.tsv) |
| Engine gameplay parity | [`tool/parity`](../tool/parity/README.md) |
| Third-party notices | [`tool/licenses`](../tool/licenses/README.md), [`licenses/licenses.txt`](../licenses/licenses.txt) |
| Website publication | [infra](../infra/README.md), [web](domains/web.md) |
