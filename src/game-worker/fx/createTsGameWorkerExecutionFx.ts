import { Effect, Exit, Scope } from "effect";
import { match } from "ts-pattern";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { GameSessionHydrationError } from "~/game-session/error/GameSessionHydrationError";
import { createGameWorkerInteractionFx } from "~/game-worker/fx/createGameWorkerInteractionFx";
import { createTsGameWorkerProjectionFx } from "~/game-worker/fx/createTsGameWorkerProjectionFx";
import { runGameWorkerOperationFx } from "~/game-worker/fx/runGameWorkerOperationFx";
import { protectGameWorkerCommitFx } from "~/game-worker/fx/protectGameWorkerCommitFx";
import { normalizeGameWorkerErrorFn } from "~/game-worker/fn/normalizeGameWorkerErrorFn";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import { createEnginePerformanceFx } from "~/game-performance/fx/createEnginePerformanceFx";
import { ObserveSimulationAdvance } from "~/game-tick/context/ObserveSimulationAdvance";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { startFx } from "~/game-start/fx/startFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";

/** The explicitly selected browser backend keeps every TS engine capability private. */
export const createTsGameWorkerExecutionFx: GameWorkerExecution.FactoryFx = Effect.fn(
	"createTsGameWorkerExecutionFx",
)(function* ({
	sessionId,
	open,
	isSavingEnabledFn,
	writeSaveFx,
	performancePort,
}: GameWorkerExecution.Props) {
	const backendScope = yield* Scope.make();
	yield* Effect.addFinalizer(() => Scope.close(backendScope, Exit.void));
	const initializeFx = Effect.gen(function* () {
		const config = prepareGameConfigFn(open.config, "compiled");
		let preferences = open.preferences;
		const listeners = new Set<() => void>();
		const changedFn = () => {
			for (const listenerFn of listeners) listenerFn();
		};
		const performance =
			performancePort === undefined
				? undefined
				: yield* createEnginePerformanceFx(performancePort, sessionId).pipe(
						Scope.provide(backendScope),
						Effect.catchDefect(() => Effect.succeed(undefined)),
					);
		const session = yield* createGameSessionFx({
			config,
			startPaused: true,
			speedUpMultiplier: open.simulation.speedUpMultiplier,
			cheatsEnabledFx: Effect.sync(() => preferences.cheats),
			...(open.initial.kind === "restore"
				? {
						checkpoint: open.initial.checkpoint,
					}
				: {}),
			...(open.persistence.kind === "host"
				? {
						save: {
							intervalMs: open.persistence.autosaveIntervalMs,
							isEnabledFn: isSavingEnabledFn,
							writeFx: (
								checkpoint: CheckpointSchema.Type,
								metadata: RuntimeSaveFx.Metadata,
							) =>
								writeSaveFx({
									slot: "current",
									checkpoint,
									capturedAtSequence: metadata.sequence,
								}).pipe(Effect.asVoid),
						},
					}
				: {}),
		}).pipe(
			Effect.provideService(ObserveSimulationAdvance, performance?.recordTsFn),
			Effect.catch((cause) =>
				Effect.fail(
					cause instanceof GameSessionHydrationError
						? normalizeGameWorkerErrorFn(cause.cause, "saved-state-rejected")
						: cause,
				),
			),
		);
		yield* Scope.addFinalizer(
			backendScope,
			session.disposeWithoutSaveFx.pipe(Effect.catchCause(() => Effect.void)),
		);
		const unsubscribeFatalFn = session.subscribeFatalErrorFn(changedFn);
		yield* Scope.addFinalizer(backendScope, Effect.sync(unsubscribeFatalFn));
		const interaction = yield* createGameWorkerInteractionFx({
			session,
			config,
			dirtyFn: changedFn,
			readSimpleModeFn: () => preferences.simpleMode,
			failFn: (cause) => session.failStopFn("runtime", cause),
		}).pipe(Scope.provide(backendScope));
		const readSessionFactsFn = (
			runtime: RuntimeSchema.Type,
		): GameWorkerExecution.SessionFacts => ({
			worldTime: runtime.time,
			currentSpace: runtime.currentSpace,
			currentSpaceUid:
				runtime.spaces.find((row) => row.id === runtime.currentSpace)?.activeDef ??
				config.start.currentSpaceUid ??
				runtime.currentSpace,
			currentPlaylistUid: runtime.currentPlaylistUid ?? null,
			entrySeen: runtime.entrySeen ?? false,
			cheats: {
				...runtime.cheats,
				enabled: preferences.cheats,
			},
		});
		const projection = yield* createTsGameWorkerProjectionFx({
			session,
			config,
			readSessionFactsFn,
			readInteractionFn: () => interaction,
			followFn: (transition) => interaction.followFn(transition.runtime),
			dirtyFn: changedFn,
		}).pipe(Scope.provide(backendScope));
		const diagnostics =
			open.diagnostics === undefined
				? null
				: yield* createGameWorkerDiagnosticsFx({
						config,
						session,
						sessionId,
						identity: open.diagnostics,
						restored: open.initial.kind === "restore",
					}).pipe(Scope.provide(backendScope));
		if (open.initial.kind === "new") yield* session.runFx(startFx());
		yield* session.runFx(markCheatsEnabledFx());
		const executeFx: GameWorkerExecution["executeFx"] = (operation, context, onCommitFn) =>
			match(operation)
				.returnType<Effect.Effect<GameWorkerExecution.Result, unknown>>()
				.with(
					{
						op: "session.preferences",
					},
					({ op, payload }) =>
						Effect.gen(function* () {
							yield* session.runFx(
								protectGameWorkerCommitFx(markCheatsEnabledFx(), () => {
									if (!onCommitFn()) return false;
									preferences = payload;
									return true;
								}),
							);
							return {
								op,
								value: {},
							};
						}),
				)
				.with(
					{
						op: "interaction.cancel",
					},
					({ op, payload }) =>
						interaction.cancelFx(payload.interactionId).pipe(
							Effect.as({
								op,
								value: {},
							}),
						),
				)
				.with(
					{
						op: "interaction.start",
					},
					({ op, payload }) =>
						interaction.startFx(payload, onCommitFn).pipe(
							Effect.map((accepted) => ({
								op,
								value: {
									accepted,
								},
							})),
						),
				)
				.with(
					{
						op: "interaction.execute",
					},
					({ op, payload }) =>
						interaction.executeFx(payload, onCommitFn).pipe(
							Effect.map((value) => ({
								op,
								value,
							})),
						),
				)
				.with(
					{
						op: "save.validate",
					},
					({ op, payload }) =>
						fromStateFx({
							state: payload.checkpoint.state,
						}).pipe(
							Effect.provideService(GameConfigFx, config),
							Effect.catch((cause) =>
								Effect.fail(
									normalizeGameWorkerErrorFn(cause, "admission-rejected"),
								),
							),
							Effect.as({
								op,
								value: {},
							}),
						),
				)
				.otherwise((operation) =>
					runGameWorkerOperationFx({
						session,
						config,
						operation,
						onCommitFn,
						context: {
							...context,
							boardEpoch: projection.readBoardEpochFn(),
						},
					}),
				);
		const saveManualFx = session.runFx(
			Effect.gen(function* () {
				const save = yield* RuntimeSaveFx;
				const receipt: {
					value: GameWorkerProtocolSchema.SaveReceipt | undefined;
				} = {
					value: undefined,
				};
				yield* save.saveSnapshotFx((checkpoint, metadata) =>
					writeSaveFx({
						slot: "manual",
						checkpoint,
						capturedAtSequence: metadata.sequence,
					}).pipe(
						Effect.tap((value) =>
							Effect.sync(() => {
								receipt.value = value;
							}),
						),
						Effect.asVoid,
					),
				);
				if (receipt.value === undefined)
					return yield* Effect.die(
						new Error("A manual save completed without a receipt."),
					);
				return receipt.value;
			}),
		);
		return {
			readSnapshotFn: () => {
				const current = session.getTransitionSnapshotFn();
				const fatal = session.getFatalErrorFn();
				return {
					sequence: current.sequence,
					projectionSequence: projection.readSequenceFn(),
					session: readSessionFactsFn(current.runtime),
					boardEpoch: projection.readBoardEpochFn(),
					detail: projection.readDetailFn(),
					fatal:
						fatal === null
							? null
							: {
									source: fatal.source,
									cause: fatal.cause,
								},
				};
			},
			subscribeFn: (listenerFn) => {
				listeners.add(listenerFn);
				listenerFn();
				return () => {
					listeners.delete(listenerFn);
				};
			},
			executeFx,
			setPlaybackFx: (paused) =>
				session.runFx(
					GameLoopFx.pipe(Effect.flatMap((loop) => (paused ? loop.pause : loop.resume))),
				),
			flushSaveFx: session.flushSaveFx,
			saveManualFx,
			closeFx: (save) =>
				interaction.closeFx.pipe(
					Effect.andThen(
						save === "flush" ? session.disposeFx : session.disposeWithoutSaveFx,
					),
					Effect.andThen(Scope.close(backendScope, Exit.void)),
				),
			freezeFn: (source, cause) => {
				session.failStopFn(source, cause);
			},
			quiesceFx: session.awaitFatalQuiescenceFx.pipe(Effect.andThen(interaction.closeFx)),
			captureIncidentFx: diagnostics?.captureFx ?? Effect.succeed(null),
			setSelectionFn: projection.setSelectionFn,
			resetProjectionFn: projection.resetProjectionFn,
			readProjectionFx: projection.readProjectionFx,
			projectionPublishedFn: projection.projectionPublishedFn,
			setInteractionTargetFn: interaction.setTargetFn,
		} satisfies GameWorkerExecution;
	});
	return yield* initializeFx.pipe(
		Effect.onExit((exit) =>
			Exit.isFailure(exit) ? Scope.close(backendScope, exit) : Effect.void,
		),
	);
});
