import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameplaySpeedUpMultiplier } from "~/game-cheat/constant/GameplaySpeedUpMultiplier";
import { Effect, Exit, Scope, Semaphore } from "effect";
import { TickFx } from "~/game-tick/service/TickFx";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import type { Game } from "~/installed-game/type/Game";
import { GameSaveRestoreError } from "~/installed-game/error/GameSaveRestoreError";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { discardGameBootstrapFx } from "~/playable-game/fx/discardGameBootstrapFx";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { startFx } from "~/game-start/fx/startFx";
import { readMajorFn as readGameVersionMajorFn } from "~/game-version/fn/readMajorFn";

import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";

interface GameResourceUrls {
	readonly getFn: (resourceUid: string) => string;
	readonly releaseFx: Effect.Effect<void, never, never>;
}

export namespace createGameFx {
	export interface Props {
		packageId: string;
		runRendererEffectFn: installGameDiagnosticsFx.Props["runRendererEffectFn"];
	}
}

/**
 * Loads one package into a jointly owned session/resource aggregate.
 *
 * No partially bootstrapped Game escapes: every failure discards the session
 * without writing a save and releases all acquired installation/resource leases.
 */
export const createGameFx = Effect.fn("createGameFx")(function* ({
	packageId,
	runRendererEffectFn,
}: createGameFx.Props) {
	// Installation ownership outlives bootstrap and ends only with the returned Game.
	const installationScope = yield* Scope.make();
	const releaseInstallationFx = Scope.close(installationScope, Exit.void);
	return yield* Effect.gen(function* () {
		const loaded = yield* loadGameDirectoryFx({
			packageId,
		}).pipe(Effect.provideService(Scope.Scope, installationScope));
		const saveStorage = yield* GameSaveStorage;
		const identityFx = yield* RuntimeIdentityFx;
		const incidentStorage = yield* GameIncidentStorage;
		const saveKey: GameSaveStorage.Key = {
			packageId: loaded.descriptor.packageId,
		};
		const savedBytes = yield* saveStorage.readFx(saveKey);
		let state: StateSchema.Type | undefined;
		if (savedBytes !== null) {
			const saved = yield* decodeSerakkiSaveFx(savedBytes).pipe(
				Effect.mapError(
					(cause) =>
						new GameSaveBootstrapError({
							cause,
							saveKey,
						}),
				),
			);
			const directoryVersion = readGameVersionMajorFn(loaded.payload.version);
			const saveVersion = readGameVersionMajorFn(saved.version);
			if (saveVersion.major !== directoryVersion.major) {
				return yield* Effect.fail(
					new GameSaveBootstrapError({
						cause: new Error(
							`Save version ${saved.version} is incompatible with directory version ${loaded.payload.version}.`,
						),
						saveKey,
					}),
				);
			}
			state = saved.state;
		}
		const introduction =
			state === undefined ? loaded.payload.config.meta.introduction : undefined;
		let bootstrapComplete = false;
		let introductionPending = (introduction?.trim().length ?? 0) > 0;
		const introductionMutex = yield* Semaphore.make(1);
		const config = prepareGameConfigFn(loaded.payload.config);
		let resourceUrls: GameResourceUrls | undefined;
		// Session acquisition and its rollback ownership must cross cancellation atomically.
		return yield* Effect.acquireUseRelease(
			createGameSessionFx({
				speedUpMultiplier: GameplaySpeedUpMultiplier,
				// Load, restore and reset must reach the playable Board before automatic Tick starts.
				startPaused: true,
				config,
				...(state === undefined
					? {}
					: {
							state,
						}),
				save: {
					// Provisional bootstrap and an unacknowledged welcome cannot publish durable state.
					isEnabledFn: () => bootstrapComplete && !introductionPending,
					writeFx: (nextState) =>
						saveStorage.writeFx(
							saveKey,
							encodeSerakkiSaveFn({
								version: loaded.payload.version,
								state: nextState,
							}),
						),
				},
			}).pipe(
				Effect.mapError((cause) =>
					state === undefined
						? cause
						: new GameSaveBootstrapError({
								cause,
								saveKey,
							}),
				),
			),
			(session) =>
				Effect.gen(function* () {
					const urls = new Map(
						loaded.payload.resources.map((resource) => [
							resource.uid,
							resource.url,
						]),
					);
					resourceUrls = {
						getFn: (resourceUid) => {
							const url = urls.get(resourceUid);
							if (url === undefined)
								throw new Error(`Game resource ${resourceUid} is unavailable.`);
							return url;
						},
						releaseFx: Effect.sync(() => urls.clear()),
					};
					const liveResourceUrls = resourceUrls;
					if (state === undefined && !introductionPending) {
						// A restored save is already started; only a new state receives the initial command.
						yield* session.runFx(startFx());
					}

					const diagnostics = yield* installGameDiagnosticsFx({
						incidentStorage,
						directory: loaded.descriptor,
						config,
						restored: state !== undefined,
						runRendererEffectFn,
						session,
					});
					const closeDiagnosticsFx = (reason: "discarded" | "saved") =>
						Effect.sync(() => diagnostics.close(reason)).pipe(
							Effect.catchCause(() => Effect.void),
						);
					const game = {
						...session,
						directory: loaded.descriptor,
						config,
						resources: loaded.payload.resources.map(({ uid, type }) => ({
							uid,
							type,
						})),
						diagnosticSessionId: diagnostics.sessionId,
						disposeFx: session.disposeFx.pipe(
							Effect.tap(() => closeDiagnosticsFx("saved")),
							Effect.andThen(liveResourceUrls.releaseFx),
							Effect.andThen(releaseInstallationFx),
						),
						disposeWithoutSaveFx: session.disposeWithoutSaveFx.pipe(
							Effect.tap(() => closeDiagnosticsFx("discarded")),
							Effect.andThen(liveResourceUrls.releaseFx),
							Effect.andThen(releaseInstallationFx),
						),
						manualSaveFx: session.runFx(
							RuntimeSaveFx.pipe(
								Effect.flatMap((save) =>
									save.saveSnapshotFx((state) =>
										saveStorage.writeFx(
											saveKey,
											encodeSerakkiSaveFn({
												version: loaded.payload.version,
												state,
											}),
											"manual",
										),
									),
								),
							),
						),
						listSavesFx: saveStorage.listFx(saveKey),
						prepareRestoreFx: (slot: GameSaveSlotSchema.Type) =>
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
								) {
									return yield* Effect.fail(
										new GameSaveRestoreError({
											message:
												"This save is incompatible with the installed game.",
										}),
									);
								}
								yield* fromStateFx({
									state: saved.state,
								}).pipe(
									Effect.provideService(GameConfigFx, config),
									// Restore validation hydrates revisions outside the child session.
									Effect.provideService(RuntimeIdentityFx, identityFx),
								);
								return saveStorage.restoreFx(saveKey, bytes);
							}),
						saveKey,
						...(introductionPending
							? {
									introduction: {
										readFn: () =>
											introductionPending ? introduction : undefined,
										continueFx: session.runFx(
											introductionMutex.withPermits(1)(
												Effect.uninterruptible(
													Effect.gen(function* () {
														if (!introductionPending) return;
														// Discard reading time before any initial items can age; Board owns resume.
														const tick = yield* TickFx;
														yield* tick.rebaseWallClock;
														yield* startFx();
														// Keep save admission in the same joined command lifetime as world creation.
														introductionPending = false;
														const save = yield* RuntimeSaveFx;
														yield* save.flush;
													}),
												),
											),
										),
									},
								}
							: {}),
						getResourceUrlFn: liveResourceUrls.getFn,
					} satisfies Game;
					bootstrapComplete = true;
					return game;
				}),
			(session, exit) => {
				// Successful bootstrap transfers the session and leases to the returned Game.
				if (Exit.isSuccess(exit)) return Effect.void;
				return discardGameBootstrapFx(
					session,
					Effect.suspend(() => resourceUrls?.releaseFx ?? Effect.void),
				);
			},
		);
	}).pipe(Effect.onError(() => releaseInstallationFx));
});
