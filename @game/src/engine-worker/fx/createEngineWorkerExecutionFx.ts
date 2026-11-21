// long-file: 806 lines; one execution closure: native World lifetime, tick pacing, save settlement, finite command admission and first-failure freeze share the native handle, context, save mutex and lifecycle flags.
import { Cause, Clock, Effect, FiberSet, Option, Semaphore } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { isMatching, match, P } from "ts-pattern";
import { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { createGameRandomStateFx } from "~/game-random/fx/createGameRandomStateFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import { normalizeGameWorkerErrorFn } from "~/game-worker/fn/normalizeGameWorkerErrorFn";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { EngineWorkerContextSchema } from "~/engine-worker/schema/EngineWorkerContextSchema";
import { EnginePublicationSchema } from "~/engine-worker/schema/EnginePublicationSchema";
import { EngineReadReplySchema } from "~/engine-worker/schema/EngineReadReplySchema";
import { readPreviousBoardWitnessFn } from "~/engine-worker/fn/readPreviousBoardWitnessFn";
import { bindEngineWorkerViewFn } from "~/engine-worker/fn/bindEngineWorkerViewFn";
import { readEngineWorkerQueryFn } from "~/engine-worker/fn/readEngineWorkerQueryFn";
import { readEngineRequestErrorFn } from "~/engine-worker/fn/readEngineRequestErrorFn";
import { CheatStateSchema } from "~/game-runtime/schema/CheatStateSchema";
import { JobSchema } from "~/production-job/schema/JobSchema";
import { NativeDropItemResultSchema } from "~/engine-worker/schema/NativeDropItemResultSchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

const publicationConsumed = z.strictObject({
	pending: z.boolean(),
});
const activationNames = {
	[Skb3.ActivationResult.OpenDetail]: "open-detail",
	[Skb3.ActivationResult.Accepted]: "accepted",
	[Skb3.ActivationResult.Stale]: "stale",
} as const;
const activationResult = z.enum(Skb3.ActivationResult).transform((code) => activationNames[code]);
const relocation = z.strictObject({
	itemId: RuntimeIdSchema,
	itemUid: IdSchema,
	previousLocation: BoardLocationSchema,
	location: BoardLocationSchema,
});
const cancelled: GameWorkerErrorSchema.Type = {
	code: "cancelled",
	message: "The request was cancelled before commit.",
};

/** One C++ world on either host. JS retains static content, scalar context and delivered DTOs. */
export const createEngineWorkerExecutionFx = (
	bindingFx: Effect.Effect<EngineBinding, unknown>,
): GameWorkerExecution.FactoryFx =>
	Effect.fn("createEngineWorkerExecutionFx")(function* ({
		open,
		isSavingEnabledFn,
		writeSaveFx,
	}) {
		const config = prepareGameConfigFn(open.config, "compiled");
		const binding = yield* bindingFx;
		const initial =
			open.initial.kind === "restore"
				? open.initial
				: {
						kind: "new" as const,
						random: yield* createGameRandomStateFx(),
					};
		const clock = yield* Clock.Clock;
		let released = false;
		const native = yield* Effect.acquireRelease(
			Effect.try({
				try: () =>
					binding.createFn(
						binding.encodeFn({
							config: readCoreGameConfigFn(config),
							preferences: open.preferences,
							initial,
						}),
					),
				catch: (cause) => {
					const failure = isMatching(
						{
							nativeError: P.instanceOf(Uint8Array),
						},
						cause,
					)
						? readEngineRequestErrorFn(
								EngineErrorSchema.parse(binding.decodeFn(cause.nativeError)),
							)
						: cause;
					return open.initial.kind === "restore"
						? normalizeGameWorkerErrorFn(failure, "saved-state-rejected")
						: failure;
				},
			}),
			(owned) =>
				Effect.sync(() => {
					if (!released) {
						released = true;
						owned.free();
					}
				}),
		);
		let closing = false;
		let discarded = false;
		let paused = true;
		let fatal: GameWorkerExecution.Snapshot["fatal"] = null;
		let tickTimer: ReturnType<typeof setTimeout> | undefined;
		let saveTimer: ReturnType<typeof setTimeout> | undefined;
		let autosaveRunning = false;
		let lastSaved:
			| {
					readonly sequence: number;
					readonly cursor: number;
			  }
			| undefined;
		let context: EngineWorkerContextSchema.Type;
		let pendingProjection: {
			readonly projection: GameWorkerExecution.Projection;
			readonly resetRevision: number;
		} | null = null;
		const listeners = new Map<() => void, number>();
		let notification = 0;
		const saveMutex = yield* Semaphore.make(1);
		const runSaveFn = yield* FiberSet.makeRuntime<never>();
		let activeInteractionId: number | null = null;

		const stopTimersFn = () => {
			clearTimeout(tickTimer);
			tickTimer = undefined;
			clearTimeout(saveTimer);
			saveTimer = undefined;
		};
		const deliverFn = (seen: number, listenerFn: () => void) => {
			if (seen === notification) return;
			listeners.set(listenerFn, notification);
			listenerFn();
		};
		const notifyFn = () => {
			notification += 1;
			listeners.forEach(deliverFn);
		};
		const freezeFn: GameWorkerExecution["freezeFn"] = (source, cause) => {
			if (fatal !== null || released) return;
			fatal = {
				source,
				cause,
			};
			paused = true;
			stopTimersFn();
			notification += 1;
			listeners.forEach((seen, listenerFn) => {
				try {
					deliverFn(seen, listenerFn);
				} catch {
					/* The first failure owns this session. */
				}
			});
		};
		const nativeErrorFn = (cause: unknown) => {
			if (
				isMatching(
					{
						nativeError: P.instanceOf(Uint8Array),
					},
					cause,
				)
			)
				return readEngineRequestErrorFn(
					EngineErrorSchema.parse(binding.decodeFn(cause.nativeError)),
				);
			return cause;
		};
		const readFn = (op: keyof typeof Skb3.Query, payload: unknown = {}) => {
			try {
				return binding.decodeFn(
					native.query(
						binding.encodeFn({
							op: Skb3.Query[op],
							payload,
						}),
					),
				);
			} catch (cause) {
				throw nativeErrorFn(cause);
			}
		};
		const controlFn = (op: keyof typeof Skb3.Control, payload: unknown = {}) => {
			try {
				return EngineReadReplySchema.parse(
					binding.decodeFn(
						native.control(
							binding.encodeFn({
								op: Skb3.Control[op],
								payload,
							}),
						),
					),
				).value;
			} catch (cause) {
				throw nativeErrorFn(cause);
			}
		};
		const readContextFn = () => EngineWorkerContextSchema.parse(readFn("publication.context"));
		const readSaveCheckpointFn = () => CheckpointSchema.parse(readFn("checkpoint.save"));
		const flushSaveFx = saveMutex.withPermits(1)(
			Effect.uninterruptible(
				Effect.gen(function* () {
					if (
						released ||
						discarded ||
						open.persistence.kind !== "host" ||
						!isSavingEnabledFn()
					)
						return;
					if (
						context.readSequence === lastSaved?.sequence &&
						context.identityCursor === lastSaved.cursor
					)
						return;
					const checkpoint = yield* Effect.try(readSaveCheckpointFn);
					yield* writeSaveFx({
						slot: "current",
						capturedAtSequence: checkpoint.sequence,
						checkpoint,
					});
					lastSaved = {
						sequence: checkpoint.sequence,
						cursor: checkpoint.identityCursor,
					};
				}),
			),
		);
		const scheduleSaveFn = () => {
			if (
				// biome-ignore lint/plugin/review-long-condition: Autosave combines terminal state, host persistence, dirty checkpoint identity and the single outstanding save or timer before scheduling.
				released ||
				closing ||
				fatal !== null ||
				discarded ||
				autosaveRunning ||
				saveTimer !== undefined ||
				open.persistence.kind !== "host" ||
				!isSavingEnabledFn() ||
				(context.readSequence === lastSaved?.sequence &&
					context.identityCursor === lastSaved.cursor)
			)
				return;
			saveTimer = setTimeout(() => {
				saveTimer = undefined;
				autosaveRunning = true;
				runSaveFn(
					flushSaveFx.pipe(
						Effect.catchCause((cause) =>
							Effect.sync(() => {
								if (!Cause.hasInterruptsOnly(cause))
									freezeFn(
										"autosave",
										Option.getOrElse(
											readExactCauseFailureFn(cause),
											() => cause,
										),
									);
							}),
						),
						Effect.ensuring(
							Effect.sync(() => {
								autosaveRunning = false;
								scheduleSaveFn();
							}),
						),
					),
				);
			}, open.persistence.autosaveIntervalMs);
		};
		const commandFn = (op: keyof typeof Skb3.Command, payload: unknown) => {
			let reply: NativeCommandReplySchema.Type;
			try {
				reply = NativeCommandReplySchema.parse(
					binding.decodeFn(
						native.command(
							binding.encodeFn({
								op: Skb3.Command[op],
								payload,
							}),
						),
					),
				);
			} catch (cause) {
				throw nativeErrorFn(cause);
			}
			context = readContextFn();
			notifyFn();
			scheduleSaveFn();
			if (reply.outcome.kind === "error") throw readEngineRequestErrorFn(reply.outcome.error);
			return reply.outcome.result;
		};
		const wallStepFn = () =>
			SimulationStepMs /
			(context.session.cheats.enabled && context.session.cheats.speedUpGameplay
				? Math.max(1, open.simulation.speedUpMultiplier)
				: 1);
		const scheduleTickFn = (delayMs = wallStepFn()) => {
			clearTimeout(tickTimer);
			tickTimer = undefined;
			if (paused || released || closing || fatal !== null) return;
			tickTimer = setTimeout(() => {
				tickTimer = undefined;
				if (paused || released || closing || fatal !== null) return;
				const started = clock.monotonicTimeNanosUnsafe();
				try {
					commandFn("simulation.advance", {
						steps: 1,
					});
				} catch (cause) {
					freezeFn("tick", cause);
				}
				// Computation counts toward cadence. Late wakes discard debt and every step yields the host.
				scheduleTickFn(
					Math.max(
						1,
						wallStepFn() -
							Number(clock.monotonicTimeNanosUnsafe() - started) / 1_000_000,
					),
				);
			}, delayMs);
		};
		const releaseFx = saveMutex.withPermits(1)(
			Effect.sync(() => {
				if (released) return;
				released = true;
				discarded = true;
				stopTimersFn();
				pendingProjection = null;
				listeners.clear();
				native.free();
			}),
		);
		yield* Effect.addFinalizer(() =>
			Effect.sync(() => {
				closing = true;
				discarded = true;
				stopTimersFn();
			}).pipe(Effect.andThen(releaseFx)),
		);
		// Bootstrap is synchronous and paused. Failure leaves the scoped finalizer as sole native owner.
		yield* Effect.try(() => {
			if (open.initial.kind === "new") commandFn("game.start", {});
			else context = readContextFn();
			commandFn("session.preferences", open.preferences);
		});
		const queryFx = (operation: Parameters<typeof readEngineWorkerQueryFn>[0]["operation"]) =>
			Effect.try({
				try: () =>
					readEngineWorkerQueryFn({
						config,
						operation,
						reply: readFn(operation.op, operation.payload),
					}),
				catch: (cause) => cause,
			});
		const executeFx: GameWorkerExecution["executeFx"] = (operation, admission, onCommitFn) => {
			if (
				isMatching(
					{
						op: P.union(
							"board.read",
							"studio.instances",
							"studio.productionStatus",
							"studio.inspectState",
							"studio.boardText",
						),
					},
					operation,
				)
			)
				return queryFx(operation);
			if (operation.op === "save.validate")
				return Effect.try(() => {
					readFn("checkpoint.validate", operation.payload);
					return {
						op: operation.op,
						value: {},
					};
				}).pipe(
					Effect.catch((cause) =>
						Effect.fail(normalizeGameWorkerErrorFn(cause, "admission-rejected")),
					),
				);
			return Effect.uninterruptible(
				Effect.try({
					try: () => {
						if (
							// biome-ignore lint/plugin/review-long-condition: Released or closing sessions reject all commands; a fatal session still admits cancellation to release the held interaction.
							released ||
							closing ||
							(fatal !== null && operation.op !== "interaction.cancel")
						)
							throw {
								code: "frozen",
								message: "The native session cannot accept gameplay.",
							} satisfies GameWorkerErrorSchema.Type;
						if (
							// biome-ignore lint/plugin/review-long-condition: Manual advance and ephemeral relocation have distinct admission requirements but retain one control-unavailable rejection before execution.
							(operation.op === "simulation.advance" && !admission.manual) ||
							(operation.op === "studio.relocateItem" &&
								(!admission.manual || !admission.ephemeral))
						)
							throw {
								code: "control-unavailable",
								message: "This operation requires an admitted Manual tool session.",
							} satisfies GameWorkerErrorSchema.Type;
						if (operation.op === "studio.showSpace" && !admission.ephemeral)
							throw {
								code: "control-unavailable",
								message:
									"Showing an exact Space requires an ephemeral Studio session.",
							} satisfies GameWorkerErrorSchema.Type;
						if (!onCommitFn()) throw cancelled;
						const previousWallStep =
							operation.op === "cheat.setSpeedUp" ||
							operation.op === "session.preferences"
								? wallStepFn()
								: undefined;
						const result = match(operation)
							.returnType<GameWorkerExecution.Result>()
							.with(
								{
									op: "simulation.advance",
								},
								({ op, payload }) => {
									const simulatedMs = NonNegativeIntegerSchema.parse(
										commandFn(op, payload),
									);
									return {
										op,
										value: {
											steps: payload.steps,
											simulatedMs,
										},
									};
								},
							)
							.with(
								{
									op: "session.preferences",
								},
								({ op, payload }) => {
									commandFn(op, payload);
									return {
										op,
										value: {},
									};
								},
							)
							.with(
								{
									op: "item.activate",
								},
								({ op, payload }) => ({
									op,
									value: activationResult.parse(
										commandFn("ui.item.activate", payload),
									),
								}),
							)
							.with(
								{
									op: "production.start",
								},
								({ op, payload }) => {
									const job = JobSchema.parse(
										commandFn(
											payload.origin.kind === "tool"
												? op
												: "ui.production.start",
											payload,
										),
									);
									return {
										op,
										value: {
											jobId: job.id,
											ownerItemId: job.ownerItemId,
											productionUid: job.productionUid,
										},
									};
								},
							)
							.with(
								{
									op: "production.cancelJob",
								},
								({ op, payload }) => ({
									op,
									value: {
										cancelled: z
											.boolean()
											.parse(
												commandFn(
													payload.origin.kind === "tool"
														? op
														: "ui.production.cancelJob",
													payload,
												),
											),
									},
								}),
							)
							.with(
								{
									op: "game.acknowledgeEntry",
								},
								({ op, payload }) => ({
									op,
									value: {
										changed: z.boolean().parse(commandFn(op, payload)),
									},
								}),
							)
							.with(
								{
									op: "cheat.setSpeedUp",
								},
								({ op, payload }) => ({
									op,
									value: CheatStateSchema.parse(commandFn(op, payload)),
								}),
							)
							.with(
								{
									op: "cheat.spawnItem",
								},
								({ op, payload }) => {
									const item = StateItemSchema.parse(commandFn(op, payload));
									return {
										op,
										value: {
											itemId: item.id,
											itemUid: item.itemUid,
											revision: item.revision,
											location: item.location,
										},
									};
								},
							)
							.with(
								{
									op: "cheat.removeItem",
								},
								({ op, payload }) => {
									commandFn("ui.cheat.removeItem", payload);
									return {
										op,
										value: {
											removed: true,
										},
									};
								},
							)
							.with(
								{
									op: "cheat.setWorldTime",
								},
								({ op, payload }) => {
									commandFn(op, payload);
									return {
										op,
										value: payload,
									};
								},
							)
							.with(
								{
									op: "studio.resetSpace",
								},
								({ op, payload }) => {
									commandFn(op, payload);
									return {
										op,
										value: payload,
									};
								},
							)
							.with(
								{
									op: "studio.showSpace",
								},
								({ op, payload }) => {
									commandFn(op, payload);
									return {
										op,
										value: {
											space: context.session.currentSpace,
											spaceUid: context.session.currentSpaceUid,
										},
									};
								},
							)
							.with(
								{
									op: "studio.relocateItem",
								},
								({ op, payload }) => ({
									op,
									value: relocation.parse(commandFn(op, payload)),
								}),
							)
							.with(
								{
									op: "interaction.start",
								},
								({ op, payload }) => {
									const accepted = z
										.boolean()
										.parse(commandFn("ui.interaction.start", payload));
									if (accepted) activeInteractionId = payload.interactionId;
									return {
										op,
										value: {
											accepted,
										},
									};
								},
							)
							.with(
								{
									op: "interaction.execute",
								},
								({ op, payload }) => {
									try {
										return {
											op,
											value: NativeDropItemResultSchema.parse(
												commandFn("ui.interaction.execute", payload),
											),
										};
									} finally {
										if (
											payload.kind === "active" &&
											activeInteractionId === payload.interactionId
										)
											activeInteractionId = null;
									}
								},
							)
							.with(
								{
									op: "interaction.cancel",
								},
								({ op, payload }) => {
									commandFn("ui.interaction.cancel", payload);
									if (activeInteractionId === payload.interactionId)
										activeInteractionId = null;
									return {
										op,
										value: {},
									};
								},
							)
							.exhaustive();
						if (previousWallStep !== undefined && previousWallStep !== wallStepFn())
							scheduleTickFn();
						return result;
					},
					catch: (cause) => cause,
				}),
			);
		};
		const retireInteractionFn = () => {
			if (activeInteractionId === null) return;
			commandFn("ui.interaction.cancel", {
				interactionId: activeInteractionId,
			});
			activeInteractionId = null;
		};
		return {
			readSnapshotFn: () => ({
				sequence: context.readSequence,
				projectionSequence: context.readSequence,
				session: context.session,
				boardEpoch: context.boardEpoch,
				detail: context.detail,
				fatal,
			}),
			subscribeFn: (listenerFn) => {
				// The immediate replay also covers an in-flight notification; live Map iteration must not repeat it.
				listeners.set(listenerFn, notification);
				listenerFn();
				return () => {
					listeners.delete(listenerFn);
				};
			},
			executeFx,
			setPlaybackFx: (nextPaused) =>
				Effect.sync(() => {
					paused = nextPaused;
					scheduleTickFn();
					scheduleSaveFn();
				}),
			flushSaveFx,
			saveManualFx: saveMutex.withPermits(1)(
				Effect.uninterruptible(
					Effect.gen(function* () {
						if (
							released ||
							discarded ||
							open.persistence.kind !== "host" ||
							!isSavingEnabledFn()
						)
							return yield* Effect.fail({
								code: "control-unavailable",
								message: "Saving is disabled.",
							} satisfies GameWorkerErrorSchema.Type);
						const checkpoint = yield* Effect.try(readSaveCheckpointFn);
						return yield* writeSaveFx({
							slot: "manual",
							capturedAtSequence: checkpoint.sequence,
							checkpoint,
						});
					}),
				),
			),
			closeFx: (save) =>
				Effect.gen(function* () {
					if (released) return;
					closing = true;
					paused = true;
					stopTimersFn();
					yield* Effect.try(retireInteractionFn);
					if (save === "discard") discarded = true;
					else yield* flushSaveFx;
					yield* releaseFx;
				}),
			freezeFn,
			quiesceFx: Effect.try(() => {
				paused = true;
				stopTimersFn();
				if (!released) retireInteractionFn();
			}).pipe(Effect.andThen(saveMutex.withPermits(1)(Effect.void))),
			setSelectionFn: (selection) => {
				const result = z
					.strictObject({
						viewRevision: NonNegativeIntegerSchema,
					})
					.parse(controlFn("view.set", selection));
				context = readContextFn();
				notifyFn();
				return result.viewRevision;
			},
			resetProjectionFn: () => {
				controlFn("publication.reset");
				context = readContextFn();
				notifyFn();
			},
			readProjectionFx: (previousBoard) =>
				Effect.try(() => {
					const value = EnginePublicationSchema.parse(
						readFn("publication.read", {
							previousBoard: readPreviousBoardWitnessFn(context, previousBoard),
						}),
					);
					// Every native command refreshes context before publication can read this commit.
					if (value.readSequence !== context.readSequence)
						throw new Error(
							"Publication and session context belong to different commits.",
						);
					const projection: GameWorkerExecution.Projection = {
						view: bindEngineWorkerViewFn(config, value.view),
						session: context.session,
						viewRevision: value.viewRevision,
						throughSequence: value.readSequence,
						simulationStep: value.simulationStep,
						reset: value.reset,
						liveCurrentSpaceChanged: value.liveCurrentSpaceChanged,
					};
					pendingProjection = {
						projection,
						resetRevision: value.resetRevision,
					};
					return projection;
				}),
			projectionPublishedFn: (projection) => {
				if (pendingProjection?.projection !== projection) return;
				const { pending } = publicationConsumed.parse(
					controlFn("publication.consume", {
						throughSequence: projection.throughSequence,
						viewRevision: projection.viewRevision,
						resetRevision: pendingProjection.resetRevision,
						navigationSequence: projection.liveCurrentSpaceChanged?.sequence ?? null,
					}),
				);
				pendingProjection = null;
				if (pending) notifyFn();
				else context.hasBoardFacts = false;
			},
			setInteractionTargetFn: (target) => {
				controlFn("interaction.target", target);
				notifyFn();
			},
		} satisfies GameWorkerExecution;
	});
