import { bindInstalledGamePreferencesFx } from "~/installed-game/fx/bindInstalledGamePreferencesFx";
import { bindGameWorkerHostFx } from "~/playable-game/fx/bindGameWorkerHostFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Effect, Exit, Scope } from "effect";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { createGameMediaUrlsFx } from "~/game-catalog/fx/createGameMediaUrlsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import type { Game } from "~/installed-game/type/Game";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { GameSaveSlotError } from "~/installed-game/error/GameSaveSlotError";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { installGameSessionDiagnosticsFx } from "~/playable-game/fx/installGameSessionDiagnosticsFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { readGameSaveStateFx } from "~/installed-game/fx/readGameSaveStateFx";

export namespace createGameFx {
	export interface Props {
		packageId: string;
	}
}

/** The installed aggregate owns Worker, accepted host saves and media leases together. */
export const createGameFx = Effect.fn("createGameFx")(function* ({
	packageId,
}: createGameFx.Props) {
	const scope = yield* Scope.make();
	const releaseFx = Scope.close(scope, Exit.void);
	return yield* Effect.gen(function* () {
		const loaded = yield* loadGameDirectoryFx({
			packageId,
		});
		const saveStorage = yield* GameSaveStorage;
		const preferences = yield* PlayerPreferences;
		const saveKey = {
			packageId: loaded.descriptor.packageId,
		};
		const checkpoint = (yield* readGameSaveStateFx({
			saveKey,
			version: loaded.payload.version,
		}).pipe(
			// Only this bootstrap read turns an inadmissible Current save into clear-authorizing evidence.
			Effect.mapError((error) =>
				error instanceof GameSaveSlotError
					? new GameSaveBootstrapError({
							cause: error.cause,
							saveKey: error.saveKey,
						})
					: error,
			),
		))?.checkpoint;
		const config = prepareGameConfigFn(loaded.payload.config);
		// This provisional read seeds this Worker; renderer bootstrap and accepted Settings writes own the global projections.
		const { simpleMode } = yield* preferences.readFx;
		const playerPreferences = {
			simpleMode,
		};
		const resourceUrls = yield* createGameMediaUrlsFx(loaded.payload.resources);
		yield* Effect.addFinalizer(() => resourceUrls.releaseFx);
		const identityFx = yield* RuntimeIdentityFx;
		const sessionId = yield* identityFx;
		const diagnostics = yield* installGameSessionDiagnosticsFx({
			restored: checkpoint !== undefined,
			sessionId,
			data: {
				packageId: loaded.descriptor.packageId,
				contentHash: loaded.descriptor.contentHash,
				serakki: loaded.descriptor.serakki,
				gameVersion: loaded.descriptor.version,
			},
		});
		const client = yield* createGameWorkerClientFx({
			sessionId,
			open: {
				config: loaded.payload.config,
				initial:
					checkpoint === undefined
						? {
								kind: "new",
							}
						: {
								kind: "restore",
								checkpoint,
							},
				preferences: playerPreferences,
				simulation: {
					mode: "automatic",
				},
				persistence: {
					kind: "host",
					autosaveIntervalMs: 300_000,
				},
			},
			saveFn: (request) =>
				Effect.runPromise(
					saveStorage
						.writeFx(
							saveKey,
							encodeSerakkiSaveFn({
								version: loaded.payload.version,
								checkpoint: request.checkpoint,
							}),
							request.slot,
						)
						.pipe(
							Effect.as({
								slot: request.slot,
							}),
						),
				),
		}).pipe(
			Effect.mapError((cause) =>
				checkpoint !== undefined && cause.code === "saved-state-rejected"
					? new GameSaveBootstrapError({
							cause,
							saveKey,
						})
					: cause,
			),
		);
		const retireHostFx = yield* bindGameWorkerHostFx(client);
		const retirePreferencesFx = yield* bindInstalledGamePreferencesFx(
			client,
			playerPreferences,
		);

		const disposeFx = (save: "flush" | "discard") =>
			retirePreferencesFx.pipe(
				Effect.andThen(retireHostFx),
				Effect.andThen(Effect.tryPromise(() => client.closeFn(save))),
				Effect.andThen(() =>
					diagnostics.closeFx(
						save === "flush" ? "saved" : "discarded",
						client.getViewFn().throughSequence,
					),
				),
				Effect.andThen(releaseFx),
				Effect.uninterruptible,
			);
		return {
			...client,
			directory: loaded.descriptor,
			config,
			saveKey,
			resources: loaded.payload.resources.map(({ uid, type }) => ({
				uid,
				type,
			})),
			diagnosticSessionId: sessionId,
			disposeFx: disposeFx("flush"),
			disposeWithoutSaveFx: disposeFx("discard"),
			manualSaveFx: requestGameWorkerFx({
				game: client,
				request: {
					op: "save.manual",
					payload: {},
				},
			}).pipe(Effect.asVoid),
			listSavesFx: saveStorage.listFx(saveKey),
			prepareRestoreFx: (slot) =>
				Effect.gen(function* () {
					const saved = yield* readGameSaveStateFx({
						saveKey,
						version: loaded.payload.version,
						slot,
					}).pipe(Effect.provideService(GameSaveStorage, saveStorage));
					if (saved === undefined)
						return yield* Effect.fail(
							new GameSaveSlotError({
								cause: new Error("This save is not available."),
								saveKey,
								slot,
							}),
						);
					yield* requestGameWorkerFx({
						game: client,
						request: {
							op: "save.validate",
							payload: {
								checkpoint: saved.checkpoint,
							},
						},
					});
					return saveStorage.restoreFx(saveKey, saved.bytes);
				}),
			getResourceUrlFn: resourceUrls.getFn,
		} satisfies Game;
	}).pipe(
		Scope.provide(scope),
		Effect.onExit((exit) => (Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void)),
	);
});
