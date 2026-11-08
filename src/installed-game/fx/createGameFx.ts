import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { bindInstalledGamePreferencesFx } from "~/installed-game/fx/bindInstalledGamePreferencesFx";
import { bindGameWorkerHostFx } from "~/playable-game/fx/bindGameWorkerHostFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Clock, Effect, Exit, Scope } from "effect";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { createGameEntryAcknowledgementFx } from "~/game-onboarding/fx/createGameEntryAcknowledgementFx";
import { createGameMediaUrlsFx } from "~/game-catalog/fx/createGameMediaUrlsFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameplaySpeedUpMultiplier } from "~/game-cheat/constant/GameplaySpeedUpMultiplier";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import type { Game } from "~/installed-game/type/Game";
import { GameSaveRestoreError } from "~/installed-game/error/GameSaveRestoreError";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { readGameSaveStateFx } from "~/installed-game/fx/readGameSaveStateFx";
import { readMajorFn as readGameVersionMajorFn } from "~/game-version/fn/readMajorFn";

export namespace createGameFx {
	export interface Props {
		packageId: string;
		runRendererEffectFn: installGameDiagnosticsFx.Props["runRendererEffectFn"];
	}
}

/** The installed aggregate owns Worker, accepted host saves, entry acknowledgement and media leases together. */
export const createGameFx = Effect.fn("createGameFx")(function* ({
	packageId,
	runRendererEffectFn,
}: createGameFx.Props) {
	const scope = yield* Scope.make();
	const releaseFx = Scope.close(scope, Exit.void);
	return yield* Effect.gen(function* () {
		const loaded = yield* loadGameDirectoryFx({
			packageId,
		});
		const saveStorage = yield* GameSaveStorage;
		const incidentStorage = yield* GameIncidentStorage;
		const preferences = yield* GameOnboardingPreferences;
		const clock = yield* Clock.Clock;
		const saveKey = {
			packageId: loaded.descriptor.packageId,
		};
		const state = yield* readGameSaveStateFx({
			saveKey,
			version: loaded.payload.version,
		});
		const config = prepareGameConfigFn(loaded.payload.config);
		// These provisional reads seed this Worker; renderer bootstrap and accepted Settings writes own the global projections.
		const playerPreferences = {
			simpleMode: yield* (yield* SimpleModePreferences).readFx,
			cheats: yield* (yield* CheatAvailabilityPreferences).readFx,
		};
		const resourceUrls = yield* createGameMediaUrlsFx(loaded, yield* GameDirectoryStorage);
		yield* Effect.addFinalizer(() => resourceUrls.releaseFx);
		const identityFx = yield* RuntimeIdentityFx;
		const sessionId = yield* identityFx;
		const diagnostics = yield* installGameDiagnosticsFx({
			incidentStorage,
			directory: loaded.descriptor,
			config,
			restored: state !== undefined,
			runRendererEffectFn,
			sessionId,
		});
		const client = yield* createGameWorkerClientFx({
			sessionId,
			diagnosticsFn: diagnostics.acceptFn,
			open: {
				contentKey: loaded.descriptor.contentHash,
				config: loaded.payload.config,
				initial:
					state === undefined
						? {
								kind: "new",
							}
						: {
								kind: "restore",
								state,
							},
				preferences: playerPreferences,
				simulation: {
					mode: "automatic",
					speedUpMultiplier: GameplaySpeedUpMultiplier,
				},
				persistence: {
					kind: "host",
					autosaveIntervalMs: 300_000,
				},
				diagnostics: {
					packageId: loaded.descriptor.packageId,
					contentHash: loaded.descriptor.contentHash,
					gameVersion: loaded.descriptor.version,
					serakkiVersion: loaded.descriptor.serakki,
				},
			},
			saveFn: (request) =>
				Effect.runPromise(
					saveStorage
						.writeFx(
							saveKey,
							encodeSerakkiSaveFn({
								version: loaded.payload.version,
								state: request.state,
							}),
							request.slot,
						)
						.pipe(
							Effect.flatMap(() =>
								identityFx.pipe(
									Effect.map((writeId) => ({
										writeId,
										slot: request.slot,
										savedAtUnixMs: clock.currentTimeMillisUnsafe(),
									})),
								),
							),
						),
				),
		}).pipe(
			Effect.mapError((cause) =>
				state === undefined
					? cause
					: new GameSaveBootstrapError({
							cause,
							saveKey,
						}),
			),
		);
		const retireHostFx = yield* bindGameWorkerHostFx(client);
		const retirePreferencesFx = yield* bindInstalledGamePreferencesFx(
			client,
			playerPreferences,
		);

		const entry = yield* createGameEntryAcknowledgementFx({
			game: client,
			preferences,
		});
		const disposeFx = (save: "flush" | "discard") =>
			entry.retireFx.pipe(
				// An earlier entry flush may fail; closing still gets its own durable flush/discard receipt.
				Effect.catchCause((cause) =>
					Effect.logWarning("Game entry settlement failed before close.", cause),
				),
				Effect.andThen(retirePreferencesFx),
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
			acknowledgeEntryFx: entry.acknowledgeFx,
			disposeFx: disposeFx("flush"),
			disposeWithoutSaveFx: disposeFx("discard"),
			flushSaveFx: requestGameWorkerFx({
				game: client,
				request: {
					op: "save.flush",
					payload: {},
				},
			}).pipe(Effect.asVoid),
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
					const bytes = yield* saveStorage.readFx(saveKey, slot);
					if (bytes === null)
						return yield* Effect.fail(
							new GameSaveRestoreError({
								message: "This save is not available.",
							}),
						);
					const saved = yield* decodeSerakkiSaveFx(bytes);
					if (
						readGameVersionMajorFn(saved.version).major !==
						readGameVersionMajorFn(loaded.payload.version).major
					)
						return yield* Effect.fail(
							new GameSaveRestoreError({
								message: "This save is incompatible with the installed game.",
							}),
						);
					yield* requestGameWorkerFx({
						game: client,
						request: {
							op: "save.validate",
							payload: {
								state: saved.state,
							},
						},
					});
					return saveStorage.restoreFx(saveKey, bytes);
				}),
			getResourceUrlFn: resourceUrls.getFn,
		} satisfies Game;
	}).pipe(
		Scope.provide(scope),
		Effect.onExit((exit) => (Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void)),
	);
});
