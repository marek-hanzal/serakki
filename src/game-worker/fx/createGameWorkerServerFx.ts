import { createEnginePerformanceFx } from "~/game-performance/fx/createEnginePerformanceFx";
import { ObserveSimulationAdvance } from "~/game-tick/context/ObserveSimulationAdvance";
import { protectGameWorkerCommitFx } from "~/game-worker/fx/protectGameWorkerCommitFx";
import { Cause, Deferred, Effect, Exit, Fiber, FiberSet, Option, Scope, Semaphore } from "effect";
import { isMatching, match, P } from "ts-pattern";
import { z } from "zod";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import { GameWorkerLimits } from "~/game-worker/constant/GameWorkerLimits";
import { normalizeGameWorkerErrorFn } from "~/game-worker/fn/normalizeGameWorkerErrorFn";
import { readGameWorkerOriginErrorFn } from "~/game-worker/fn/readGameWorkerOriginErrorFn";
import { runGameWorkerOperationFx } from "~/game-worker/fx/runGameWorkerOperationFx";
import { createGameWorkerPublicationFx } from "~/game-worker/fx/createGameWorkerPublicationFx";
import { createGameWorkerInteractionFx } from "~/game-worker/fx/createGameWorkerInteractionFx";
import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { GameSessionHydrationError } from "~/game-session/error/GameSessionHydrationError";
import type { GameSession } from "~/game-session/type/GameSession";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import { startFx } from "~/game-start/fx/startFx";
import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { RuntimeStoreObservationFx } from "~/game-runtime/context/RuntimeStoreObservationFx";
import { createGameWorkerShadowFx } from "~/game-worker-shadow/fx/createGameWorkerShadowFx";
import type { RustShadowTransport } from "~/game-worker-shadow/type/RustShadowTransport";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { GameWorkerShadowIntentFx } from "~/game-worker-shadow/context/GameWorkerShadowIntentFx";

type Request = Extract<
	GameWorkerProtocolSchema.Type,
	{
		kind: "request";
	}
>;
type HostReply = Extract<
	GameWorkerProtocolSchema.Type,
	{
		kind: "host-reply";
	}
>;
type ReplyOutcome = Extract<
	GameWorkerProtocolSchema.Type,
	{
		kind: "reply";
	}
>["outcome"];
type CloseResult = GameWorkerProtocolSchema.Value<"session.close">;
interface PendingRequest {
	readonly message: Request;
	readonly ordinary: boolean;
	phase: "queued" | "planning" | "protected" | "cancelled" | "settled";
	fiber: Fiber.Fiber<void, never> | null;
}
const requestHeaderSchema = z.object({
	kind: z.literal("request"),
	protocol: z.unknown(),
	sessionId: IdSchema,
	requestId: NonNegativeIntegerSchema,
});
const controlFn = (op: GameWorkerProtocolSchema.Operation["op"]) =>
	match(op)
		.with(
			"session.open",
			"session.activate",
			"session.close",
			"session.fail",
			"request.cancel",
			"playback.set",
			"view.set",
			"interaction.cancel",
			() => true,
		)
		.otherwise(() => false);
const queryFn = (op: GameWorkerProtocolSchema.Operation["op"]) =>
	match(op)
		.with(
			"board.read",
			"studio.boardText",
			"studio.instances",
			"studio.productionStatus",
			"studio.inspectState",
			"save.validate",
			() => true,
		)
		.otherwise(() => false);
const cancelled: GameWorkerErrorSchema.Type = {
	code: "cancelled",
	message: "The request was cancelled before commit.",
};

/** Interrupted protected work cannot promise rollback; known admission errors remain recoverable. */
const readRequestFailureFn = (request: PendingRequest, failure: Cause.Cause<unknown>) => {
	const cause = Cause.squash(failure);
	if (Cause.hasInterruptsOnly(failure)) {
		const error: GameWorkerErrorSchema.Type =
			request.phase === "protected" && request.message.operation.op !== "session.open"
				? {
						code: "outcome-unknown",
						message: "The protected operation lost its settlement channel.",
					}
				: cancelled;
		return {
			cause,
			error,
			fatal: false,
		};
	}
	const operation = request.message.operation;
	if (
		isMatching(
			{
				op: "session.open",
				payload: {
					initial: {
						kind: "restore",
					},
				},
			},
			operation,
		)
	) {
		const typed = readExactCauseFailureFn(failure);
		if (Option.isSome(typed) && typed.value instanceof GameSessionHydrationError)
			return {
				cause: typed.value.cause,
				error: normalizeGameWorkerErrorFn(typed.value.cause, "saved-state-rejected"),
				fatal: true,
			};
	}
	return match(GameWorkerErrorSchema.safeParse(cause))
		.with(
			{
				success: true,
			},
			({ data }) => ({
				cause,
				error: data,
				fatal: data.code === "save-failed",
			}),
		)
		.with(
			{
				success: false,
			},
			() => ({
				cause,
				error: normalizeGameWorkerErrorFn(cause),
				fatal: true,
			}),
		)
		.exhaustive();
};

const readLifecycleAdmissionFn = (
	lifecycle: GameWorkerProtocolSchema.Control["lifecycle"],
	op: GameWorkerProtocolSchema.Operation["op"],
): GameWorkerErrorSchema.Type | null =>
	match(lifecycle)
		.with("active", () => null)
		.with("prepared", () =>
			controlFn(op) || queryFn(op) || op === "session.preferences"
				? null
				: {
						code: "not-active" as const,
						message: "The session is not active.",
					},
		)
		.with("closing", "closed", () =>
			op === "session.close" || op === "request.cancel"
				? null
				: {
						code: "closing" as const,
						message: "The session is closing.",
					},
		)
		.with("frozen", () =>
			queryFn(op) ||
			match(op)
				.with(
					"session.close",
					"session.fail",
					"request.cancel",
					"interaction.cancel",
					"save.flush",
					() => true,
				)
				.otherwise(() => false)
				? null
				: {
						code: "frozen" as const,
						message: "The session is frozen.",
					},
		)
		.exhaustive();

/** Owns one process session, ordered request admission and durable host-write settlement. */
export const createGameWorkerServerFx = Effect.fn("createGameWorkerServerFx")(function* ({
	postMessageFn,
	readRustShadowTransportFn,
	readPerformancePortFn,
}: {
	readonly postMessageFn: (message: GameWorkerProtocolSchema.Type) => void;
	readonly readRustShadowTransportFn?: () => RustShadowTransport | undefined;
	readonly readPerformancePortFn?: () => MessagePort | undefined;
}) {
	const ownerScope = yield* Scope.make();
	const runFn = yield* FiberSet.makeRuntime<never, void, never>().pipe(Scope.provide(ownerScope));
	const playbackGate = yield* Semaphore.make(1);
	let sessionId: string | null = null;
	let session: GameSession | null = null;
	let shadow: createGameWorkerShadowFx.Output | null = null;
	let config: GameConfig | null = null;
	let opened: Pick<
		GameWorkerProtocolSchema.Open,
		"preferences" | "simulation" | "persistence"
	> | null = null;
	let openReady = false;
	let opening: PendingRequest | null = null;
	let publication: createGameWorkerPublicationFx.Output | null = null;
	let interaction: createGameWorkerInteractionFx.Output | null = null;
	let diagnostics: createGameWorkerDiagnosticsFx.Output | null = null;
	let lifecycle: GameWorkerProtocolSchema.Control["lifecycle"] = "prepared";
	let activated = false;
	let statusRevision = 0;
	let statusSignature = "";
	let playbackRevision = 0;
	let mode: "automatic" | "manual" = "automatic";
	let paused = true;
	let lastStateChangeSequence = 0;
	let lastCurrentReceipt: GameWorkerProtocolSchema.SaveReceipt | null = null;
	let hostRequestId = 0;
	let lastCurrentWrite = 0;
	let hostWrite: {
		id: number;
		slot: "current" | "manual";
		result: Deferred.Deferred<HostReply["outcome"], GameWorkerErrorSchema.Type>;
	} | null = null;
	let fatal: GameWorkerErrorSchema.Type | null = null;
	let fatalCaptureDone: Deferred.Deferred<void> | null = null;
	let transportAvailable = true;
	let lastRequestId = -1;
	let ordinaryCount = 0;
	let running: PendingRequest | null = null;
	let closeAttempt: Deferred.Deferred<CloseResult, unknown> | null = null;
	let closedResult: CloseResult | null = null;
	const requests = new Map<number, PendingRequest>();
	const queue: PendingRequest[] = [];

	const sequenceFn = () => session?.getTransitionSnapshotFn().sequence ?? 0;
	const readControlFn = (
		runtime = session?.getSnapshotFn(),
	): GameWorkerProtocolSchema.Control => {
		return {
			statusRevision,
			lifecycle,
			playback: {
				revision: playbackRevision,
				mode,
				paused,
				running: lifecycle === "active" && mode === "automatic" && !paused,
				speedMultiplier:
					opened?.preferences.cheats && runtime?.cheats.speedUpGameplay
						? Math.max(1, opened?.simulation.speedUpMultiplier ?? 1)
						: 1,
			},
			persistence: {
				enabled: activated && opened?.persistence.kind === "host",
				dirty:
					opened?.persistence.kind === "host" &&
					(lastCurrentReceipt === null ||
						lastStateChangeSequence > lastCurrentReceipt.coveredSequence),
				writePending: hostWrite !== null,
				durableThroughSequence: lastCurrentReceipt?.coveredSequence ?? null,
			},
		};
	};
	const readSessionFn = (runtime: RuntimeSchema.Type): GameWorkerProtocolSchema.Session => ({
		...readControlFn(runtime),
		worldTime: runtime.time,
		currentSpace: runtime.currentSpace,
		currentSpaceUid:
			runtime.spaceUidByInstance[runtime.currentSpace] ??
			config?.start.currentSpaceUid ??
			runtime.currentSpace,
		currentPlaylistUid: runtime.currentPlaylistUid ?? null,
		entrySeen: runtime.entrySeen ?? false,
		cheats: {
			...runtime.cheats,
			enabled: opened?.preferences.cheats ?? false,
		},
	});
	const postFn = (message: GameWorkerProtocolSchema.Type) => {
		if (!transportAvailable) return;
		try {
			postMessageFn(message);
		} catch (cause) {
			transportErrorFn(cause);
		}
	};
	const statusFn = () => {
		if (sessionId === null) return;
		const control = readControlFn();
		const signature = JSON.stringify({
			lifecycle: control.lifecycle,
			playback: control.playback,
			persistence: control.persistence,
			fatal,
		});
		if (statusSignature === signature) return;
		statusSignature = signature;
		statusRevision += 1;
		postFn({
			protocol: 1,
			sessionId,
			kind: "status",
			control: {
				...control,
				statusRevision,
			},
			...(fatal === null
				? {}
				: {
						error: fatal,
					}),
		});
	};
	const replyFn = (request: PendingRequest, outcome: ReplyOutcome) => {
		if (request.phase === "settled") return;
		request.phase = "settled";
		requests.delete(request.message.requestId);
		if (request.ordinary) ordinaryCount -= 1;
		postFn({
			protocol: 1,
			sessionId: request.message.sessionId,
			kind: "reply",
			requestId: request.message.requestId,
			settledThroughSequence: sequenceFn(),
			outcome,
		});
	};
	const rejectFn = (message: Request, error: GameWorkerErrorSchema.Type) =>
		postFn({
			protocol: 1,
			sessionId: message.sessionId,
			kind: "reply",
			requestId: message.requestId,
			settledThroughSequence: sequenceFn(),
			outcome: {
				kind: "error",
				error,
			},
		});
	const retireHostWriteFn = (message: string) => {
		if (hostWrite === null) return;
		Deferred.doneUnsafe(
			hostWrite.result,
			Effect.fail({
				code: "outcome-unknown",
				message,
			}),
		);
	};
	const freezeFn = (
		cause: unknown,
		code: GameWorkerErrorSchema.Type["code"] = "internal-failure",
	) => {
		const error = normalizeGameWorkerErrorFn(cause, code);
		// A rejected receipt cannot arrive again, including after another failure froze this session.
		if (error.code === "invalid-message")
			retireHostWriteFn("The host save receipt could not be validated.");
		if (fatal !== null || lifecycle === "closed") return;
		fatal = error;
		const settlingRequest =
			[
				running,
				opening,
			].find((request) => request?.phase === "protected") ?? null;
		if (running?.phase === "planning") running.phase = "cancelled";
		const captureDone = Deferred.makeUnsafe<void>();
		fatalCaptureDone = captureDone;
		lifecycle = "frozen";
		paused = true;
		publication?.stopFn();
		for (const request of queue.splice(0))
			replyFn(request, {
				kind: "error",
				error: {
					code: "frozen",
					message: "The session is frozen.",
				},
			});
		const source = match(error.code)
			.with("presentation-failed", () => "presentation" as const)
			.with("save-failed", () => "autosave" as const)
			.otherwise(() => "runtime" as const);
		session?.failStopFn(source, cause);
		runFn(
			Effect.gen(function* () {
				// Runtime fibers may already be executing before runFn returns their handle.
				yield* Effect.yieldNow;
				yield* session?.awaitFatalQuiescenceFx ?? Effect.void;
				yield* interaction?.closeFx ?? Effect.void;
				if (settlingRequest?.fiber !== null && settlingRequest?.fiber !== undefined)
					yield* Fiber.await(settlingRequest.fiber);
				// Capture only after the last admitted canonical assignment; evidence cannot replace its failure.
				try {
					if (sessionId !== null && diagnostics !== null)
						postFn({
							protocol: 1,
							sessionId,
							kind: "diagnostics",
							capture: diagnostics.captureFn(),
						});
				} catch {
					/* The first fatal status remains authoritative. */
				}
			}).pipe(Effect.ensuring(Deferred.succeed(captureDone, undefined))),
		);
		statusFn();
	};
	const transportErrorFn = (cause: unknown) => {
		transportAvailable = false;
		retireHostWriteFn("The save transport was lost.");
		freezeFn(cause, "outcome-unknown");
	};
	const writeHostFx = (
		slot: "current" | "manual",
		state: StateSchema.Type,
		metadata: RuntimeSaveFx.Metadata,
	) =>
		Effect.gen(function* () {
			if (sessionId === null || !transportAvailable)
				return yield* Effect.fail({
					code: "save-failed",
					message: "The host save capability is unavailable.",
				} satisfies GameWorkerErrorSchema.Type);
			if (hostWrite !== null)
				return yield* Effect.die(
					new Error("RuntimeSave admitted overlapping host writes."),
				);
			const result = yield* Deferred.make<HostReply["outcome"], GameWorkerErrorSchema.Type>();
			const id = ++hostRequestId;
			hostWrite = {
				id,
				slot,
				result,
			};
			statusFn();
			postFn({
				protocol: 1,
				sessionId,
				kind: "host-request",
				hostRequestId: id,
				op: "save.write",
				payload: {
					slot,
					state,
					capturedAtSequence: metadata.sequence,
				},
			});
			const outcome = yield* Deferred.await(result).pipe(
				Effect.ensuring(
					Effect.sync(() => {
						hostWrite = null;
						statusFn();
					}),
				),
			);
			return yield* match(outcome)
				.with(
					{
						kind: "error",
					},
					({ error }) =>
						Effect.fail({
							...error,
							code: "save-failed",
						} satisfies GameWorkerErrorSchema.Type),
				)
				.with(
					{
						kind: "ok",
					},
					({ receipt: written }) =>
						Effect.sync(() => {
							const receipt: GameWorkerProtocolSchema.SaveReceipt = {
								...written,
								status: "written",
								coveredSequence: metadata.sequence,
							};
							if (slot === "current") {
								lastCurrentReceipt = receipt;
								lastCurrentWrite = id;
							}
							statusFn();
							return receipt;
						}),
				)
				.exhaustive();
		});
	const cancelFx = (targetRequestId: number) =>
		Effect.gen(function* () {
			const target = requests.get(targetRequestId);
			if (target === undefined || target.phase === "settled")
				return "already-settled" as const;
			if (!target.ordinary || target.phase === "protected") return "too-late" as const;
			target.phase = "cancelled";
			if (target.fiber === null) {
				const index = queue.indexOf(target);
				if (index >= 0) queue.splice(index, 1);
				replyFn(target, {
					kind: "error",
					error: cancelled,
				});
			} else yield* Fiber.interrupt(target.fiber);
			return "cancelled-before-commit" as const;
		});
	const closeFx = (save: "flush" | "discard"): Effect.Effect<CloseResult, unknown> =>
		Effect.uninterruptible(
			Effect.gen(function* () {
				if (closedResult !== null) return closedResult;
				if (closeAttempt !== null) return yield* Deferred.await(closeAttempt);
				const result = yield* Deferred.make<CloseResult, unknown>();
				closeAttempt = result;
				const wasFrozen = lifecycle === "frozen";
				lifecycle = "closing";
				if (running?.phase === "planning") running.phase = "cancelled";
				paused = true;
				publication?.stopFn();
				statusFn();
				for (const request of queue.splice(0))
					replyFn(request, {
						kind: "error",
						error: cancelled,
					});
				// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Close joins the opening and active requests, releases interaction ownership and settles the final save in this exact order.
				const attempt = Effect.gen(function* () {
					if (opening?.fiber !== null && opening?.fiber !== undefined) {
						if (!openReady) yield* Fiber.interrupt(opening.fiber);
						else yield* Fiber.join(opening.fiber);
					}
					if (session === null)
						return {
							commitSequence: 0,
							save: null,
						} satisfies CloseResult;
					if (!wasFrozen && session.getFatalErrorFn() === null)
						yield* session.runFx(GameLoopFx.pipe(Effect.flatMap((loop) => loop.pause)));
					const current = running;
					if (current !== null && current.fiber !== null) {
						if (current.phase === "planning" || current.phase === "cancelled")
							yield* cancelFx(current.message.requestId);
						yield* Fiber.join(current.fiber);
					}
					if (fatalCaptureDone !== null) yield* Deferred.await(fatalCaptureDone);
					yield* interaction?.closeFx ?? Effect.void;
					const previousWrite = lastCurrentWrite;
					yield* activated && save === "flush"
						? session.disposeFx
						: session.disposeWithoutSaveFx;
					return {
						commitSequence: sequenceFn(),
						save:
							activated && save === "flush" && lastCurrentReceipt !== null
								? {
										...lastCurrentReceipt,
										status:
											lastCurrentWrite === previousWrite
												? ("already-current" as const)
												: ("written" as const),
									}
								: null,
					} satisfies CloseResult;
				});
				const exit = yield* Effect.exit(attempt);
				closeAttempt = null;
				if (Exit.isSuccess(exit)) {
					shadow?.closeFn();
					closedResult = exit.value;
					lifecycle = "closed";
				} else {
					lifecycle = "frozen";
					freezeFn(Cause.squash(exit.cause), "save-failed");
				}
				statusFn();
				yield* Deferred.done(result, exit);
				return yield* exit;
			}),
		);
	const openFx = (payload: GameWorkerProtocolSchema.Open) =>
		Effect.gen(function* () {
			opened = {
				preferences: payload.preferences,
				simulation: payload.simulation,
				persistence: payload.persistence,
			};
			config = prepareGameConfigFn(payload.config);
			mode = payload.simulation.mode;
			const performancePort = readPerformancePortFn?.();
			const performance =
				performancePort !== undefined && sessionId !== null
					? yield* createEnginePerformanceFx(performancePort, sessionId).pipe(
							Scope.provide(ownerScope),
							Effect.catchDefect(() => Effect.succeed(undefined)),
						)
					: undefined;
			const rustShadowTransport = readRustShadowTransportFn?.();
			if (rustShadowTransport !== undefined && sessionId !== null) {
				shadow = yield* createGameWorkerShadowFx({
					transport: rustShadowTransport,
					config: payload.config,
					initial: payload.initial,
					preferences: payload.preferences,
					sessionId,
					reportFn: (report) => console.info("[serakki:rust-shadow]", report),
					recordAdvanceFn: performance?.recordRustFn,
				});
				yield* Scope.addFinalizer(ownerScope, Effect.sync(shadow.closeFn));
			}
			const createFx = createGameSessionFx({
				cheatsEnabledFx: Effect.sync(() => opened?.preferences.cheats ?? false),
				config,
				startPaused: true,
				speedUpMultiplier: payload.simulation.speedUpMultiplier,
				...match(payload.initial)
					.with(
						{
							kind: "restore",
							state: P.select(),
						},
						(state) => ({
							state,
						}),
					)
					.otherwise(() => ({})),
				...match(payload.persistence)
					.with(
						{
							kind: "host",
							autosaveIntervalMs: P.select(),
						},
						(intervalMs) => ({
							save: {
								intervalMs,
								isEnabledFn: () => activated,
								writeFx: (
									state: StateSchema.Type,
									metadata: RuntimeSaveFx.Metadata,
								) => writeHostFx("current", state, metadata).pipe(Effect.asVoid),
							},
						}),
					)
					.otherwise(() => ({})),
			}).pipe(
				Effect.provideService(RuntimeStoreObservationFx, shadow?.observation),
				Effect.provideService(ObserveSimulationAdvance, performance?.recordTsFn),
			);
			const created = yield* (
				shadow === null
					? createFx
					: createFx.pipe(
							Effect.provideService(RuntimeIdentityFx, shadow.bootstrapIdentityFx),
						)
			).pipe(
				Effect.onExit((exit) =>
					Effect.sync(() => {
						if (Exit.isFailure(exit)) shadow?.bootstrapFailedFn(exit.cause);
					}),
				),
			);
			session = created;
			shadow?.initializeFn(created.getTransitionSnapshotFn());
			const unsubscribeFatalFn = created.subscribeFatalErrorFn(() => {
				const error = created.getFatalErrorFn();
				if (error !== null)
					freezeFn(
						error.cause,
						match(error.source)
							.with("autosave", () => "save-failed" as const)
							.with("presentation", () => "presentation-failed" as const)
							.otherwise(() => "invalid-runtime" as const),
					);
			});
			yield* Scope.addFinalizer(ownerScope, Effect.sync(unsubscribeFatalFn));
			publication = yield* createGameWorkerPublicationFx({
				session: created,
				config,
				readSessionFn,
				readInteractionFn: () => interaction,
				followFn: (transition) => {
					const before = readControlFn().persistence.dirty;
					if (transition.runtime !== transition.previousRuntime)
						lastStateChangeSequence = transition.sequence;
					else if (lastCurrentReceipt !== null && !before)
						lastCurrentReceipt = {
							...lastCurrentReceipt,
							coveredSequence: transition.sequence,
						};
					interaction?.followFn(transition.runtime);
					if (
						before !== readControlFn().persistence.dirty ||
						transition.runtime.cheats !== transition.previousRuntime?.cheats
					)
						statusFn();
				},
				postFrameFn: (frame) => {
					if (sessionId !== null)
						postFn({
							protocol: 1,
							sessionId,
							kind: "view",
							frame,
						});
				},
				failFn: (cause) =>
					freezeFn(
						Cause.isCause(cause) ? Cause.squash(cause) : cause,
						"projection-failed",
					),
			}).pipe(Scope.provide(ownerScope));
			interaction = yield* createGameWorkerInteractionFx({
				session: created,
				config,
				dirtyFn: publication.dirtyFn,
				readSimpleModeFn: () => opened?.preferences.simpleMode ?? false,
				failFn: (cause) => {
					if (lifecycle !== "frozen") freezeFn(cause);
				},
			}).pipe(Scope.provide(ownerScope));
			if (payload.diagnostics !== undefined && sessionId !== null)
				diagnostics = yield* createGameWorkerDiagnosticsFx({
					config,
					session: created,
					sessionId,
					identity: payload.diagnostics,
					restored: payload.initial.kind === "restore",
				}).pipe(Scope.provide(ownerScope));
			if (payload.initial.kind === "new")
				yield* created.runFx(
					startFx().pipe(
						Effect.provideService(GameWorkerShadowIntentFx, {
							op: "game.start",
							payload: {},
						}),
					),
				);
			yield* created.runFx(
				markCheatsEnabledFx().pipe(
					Effect.provideService(GameWorkerShadowIntentFx, {
						op: "session.preferences",
						payload: payload.preferences,
					}),
				),
			);

			yield* publication.throughFx(sequenceFn());
			if (lifecycle === "frozen") return yield* Effect.fail(fatal);
			openReady = true;
			statusFn();
			return {
				limits: GameWorkerLimits,
				session: readSessionFn(created.getSnapshotFn()),
			};
		});
	const operateFx = (
		request: PendingRequest,
	): Effect.Effect<GameWorkerProtocolSchema.Result, unknown> =>
		Effect.gen(function* () {
			const operation = request.message.operation;
			const protectFn = () => {
				if (request.phase === "cancelled") return false;
				request.phase = "protected";
				return true;
			};
			return yield* match(operation)
				.returnType<Effect.Effect<GameWorkerProtocolSchema.Result, unknown>>()
				.with(
					{
						op: "session.preferences",
					},
					({ op, payload }) =>
						Effect.gen(function* () {
							if (session === null || opened === null)
								return yield* Effect.fail({
									code: "not-active",
									message: "The session is not open.",
								} satisfies GameWorkerErrorSchema.Type);
							yield* session.runFx(
								markCheatsEnabledFx().pipe(
									Effect.provideService(GameWorkerShadowIntentFx, {
										op,
										payload,
									}),
									(effect) =>
										protectGameWorkerCommitFx(effect, () => {
											if (!protectFn() || opened === null) return false;
											opened = {
												...opened,
												preferences: payload,
											};
											return true;
										}),
								),
							);
							statusFn();
							publication?.dirtyFn();
							return {
								op,
								value: {},
							};
						}),
				)

				.with(
					{
						op: "session.open",
					},
					({ op, payload }) =>
						openFx(payload).pipe(
							Effect.map((value) => ({
								op,
								value,
							})),
						),
				)
				.with(
					{
						op: "session.close",
					},
					({ op, payload }) =>
						closeFx(payload.save).pipe(
							Effect.map((value) => ({
								op,
								value,
							})),
						),
				)
				.with(
					{
						op: "request.cancel",
					},
					({ op, payload }) =>
						cancelFx(payload.targetRequestId).pipe(
							Effect.map((value) => ({
								op,
								value,
							})),
						),
				)
				.with(
					{
						op: "session.fail",
					},
					({ op, payload }) =>
						Effect.sync(() => {
							freezeFn({
								code:
									payload.source === "presentation"
										? "presentation-failed"
										: "internal-failure",
								message: payload.message,
							});
							return {
								op,
								value: readControlFn(),
							};
						}),
				)
				.with(
					{
						op: "session.activate",
					},
					({ op }) =>
						Effect.sync(() => {
							if (lifecycle === "prepared") {
								activated = true;
								lifecycle = "active";
								statusFn();
								publication?.dirtyFn();
							}
							return {
								op,
								value: readControlFn(),
							};
						}),
				)
				.with(
					{
						op: "view.set",
					},
					({ op, payload }) =>
						Effect.sync(() => ({
							op,
							value: {
								viewRevision: publication?.setSelectionFn(payload) ?? 0,
							},
						})),
				)
				.with(
					{
						op: "playback.set",
					},
					({ op, payload }) =>
						playbackGate.withPermits(1)(
							Effect.gen(function* () {
								if (payload.playbackRevision > playbackRevision) {
									playbackRevision = payload.playbackRevision;
									mode = payload.mode;
									paused =
										payload.paused ||
										mode === "manual" ||
										lifecycle !== "active";
									if (session !== null && session.getFatalErrorFn() === null)
										yield* session.runFx(
											GameLoopFx.pipe(
												Effect.flatMap((loop) =>
													paused ? loop.pause : loop.resume,
												),
											),
										);
									statusFn();
								}
								return {
									op,
									value: readControlFn().playback,
								};
							}),
						),
				)
				.with(
					{
						op: "interaction.cancel",
					},
					({ op, payload }) =>
						Effect.gen(function* () {
							yield* interaction?.cancelFx(payload.interactionId) ?? Effect.void;
							return {
								op,
								value: {},
							};
						}),
				)
				.with(
					{
						op: "interaction.start",
					},
					({ op, payload }) =>
						Effect.gen(function* () {
							return {
								op,
								value: {
									accepted:
										interaction === null
											? false
											: yield* interaction.startFx(
													{
														...payload.source,
														interactionId: payload.interactionId,
													},
													protectFn,
												),
								},
							};
						}),
				)
				.with(
					{
						op: "interaction.execute",
					},
					({ op, payload }) =>
						Effect.gen(function* () {
							if (interaction === null)
								return yield* Effect.fail({
									code: "interaction-retired",
									message: "The item interaction is unavailable.",
								} satisfies GameWorkerErrorSchema.Type);
							return {
								op,
								value: yield* interaction.executeFx(payload, protectFn),
							};
						}),
				)
				.with(
					{
						op: "save.validate",
					},
					({ op, payload }) =>
						Effect.gen(function* () {
							if (config === null)
								return yield* Effect.fail({
									code: "not-active",
									message: "The session is not open.",
								} satisfies GameWorkerErrorSchema.Type);
							yield* fromStateFx({
								state: payload.state,
							}).pipe(
								Effect.provideService(GameConfigFx, config),
								Effect.catch((cause) =>
									Effect.fail(
										normalizeGameWorkerErrorFn(cause, "admission-rejected"),
									),
								),
							);
							return {
								op,
								value: {},
							};
						}),
				)
				.with(
					{
						op: "save.flush",
					},
					({ op }) =>
						Effect.gen(function* () {
							if (session === null || opened?.persistence.kind !== "host")
								return yield* Effect.fail({
									code: "unsupported-operation",
									message: "This session has no save capability.",
								} satisfies GameWorkerErrorSchema.Type);
							protectFn();
							const previous = lastCurrentWrite;
							yield* session.flushSaveFx;
							if (lastCurrentReceipt === null)
								return yield* Effect.die(
									new Error("A current save completed without a receipt."),
								);
							return {
								op,
								value: {
									...lastCurrentReceipt,
									status:
										previous === lastCurrentWrite
											? "already-current"
											: "written",
								},
							};
						}),
				)
				.with(
					{
						op: "save.manual",
					},
					({ op }) =>
						Effect.gen(function* () {
							if (session === null || opened?.persistence.kind !== "host")
								return yield* Effect.fail({
									code: "unsupported-operation",
									message: "This session has no save capability.",
								} satisfies GameWorkerErrorSchema.Type);
							protectFn();
							const receipt: {
								value: GameWorkerProtocolSchema.SaveReceipt | null;
							} = {
								value: null,
							};
							yield* session.runFx(
								RuntimeSaveFx.pipe(
									Effect.flatMap((save) =>
										save.saveSnapshotFx((state, metadata) =>
											writeHostFx("manual", state, metadata).pipe(
												Effect.tap((value) =>
													Effect.sync(() => {
														receipt.value = value;
													}),
												),
												Effect.asVoid,
											),
										),
									),
								),
							);
							if (receipt.value === null)
								return yield* Effect.die(
									new Error("A manual save completed without a receipt."),
								);
							return {
								op,
								value: receipt.value,
							};
						}),
				)
				.otherwise((operation) =>
					Effect.gen(function* () {
						if (session === null || config === null || publication === null)
							return yield* Effect.fail({
								code: "not-active",
								message: "The session is not open.",
							} satisfies GameWorkerErrorSchema.Type);
						yield* publication.throughFx(sequenceFn());
						return yield* runGameWorkerOperationFx({
							session,
							config,
							operation,
							onCommitFn: protectFn,
							context: {
								boardEpoch: publication.readBoardEpochFn(),
								manual: mode === "manual",
							},
						});
					}),
				);
		});
	const executeFx = (request: PendingRequest) =>
		Effect.uninterruptibleMask((restoreFx) =>
			Effect.gen(function* () {
				if (request.phase === "cancelled" || request.phase === "settled") return;
				request.phase = request.ordinary ? "planning" : "protected";
				const exit = yield* Effect.exit(restoreFx(operateFx(request)));
				if (Exit.isSuccess(exit)) {
					if (!queryFn(request.message.operation.op))
						publication?.barrierFn(sequenceFn());
					replyFn(request, {
						kind: "ok",
						result: exit.value,
					});
				} else {
					const failure = readRequestFailureFn(request, exit.cause);
					if (failure.fatal) freezeFn(failure.cause, failure.error.code);
					replyFn(request, {
						kind: "error",
						error: failure.error,
					});
				}
			}),
		);
	const startNextFn = () => {
		if (running !== null || lifecycle === "closing" || lifecycle === "closed") return;
		const next = queue.shift();
		if (next === undefined) return;
		running = next;
		next.fiber = runFn(
			executeFx(next).pipe(
				Effect.ensuring(
					Effect.sync(() => {
						if (running === next) running = null;
						startNextFn();
					}),
				),
			),
		);
	};
	const receiveFn = (data: unknown) => {
		const parsed = GameWorkerProtocolSchema.safeParse(data);
		if (!parsed.success) {
			const header = requestHeaderSchema.safeParse(data);
			if (header.success && (sessionId === null || header.data.sessionId === sessionId))
				postFn({
					protocol: 1,
					sessionId: header.data.sessionId,
					kind: "reply",
					requestId: header.data.requestId,
					settledThroughSequence: sequenceFn(),
					outcome: {
						kind: "error",
						error: {
							code:
								header.data.protocol === 1
									? "invalid-message"
									: "protocol-mismatch",
							message: "The Worker request does not match this protocol.",
						},
					},
				});
			else if (sessionId !== null)
				freezeFn({
					code: "invalid-message",
					message: "The Worker received an invalid message.",
				});
			return;
		}
		const message = parsed.data;
		if (sessionId !== null && message.sessionId !== sessionId) return;
		match(message)
			.with(
				{
					kind: "host-reply",
				},
				(reply) => {
					if (hostWrite?.id !== reply.hostRequestId) return;
					const settlementFx = match(reply.outcome)
						.returnType<
							Effect.Effect<HostReply["outcome"], GameWorkerErrorSchema.Type>
						>()
						.with(
							{
								kind: "ok",
								receipt: {
									slot: P.not(hostWrite.slot),
								},
							},
							() =>
								Effect.fail({
									code: "save-failed",
									message: "The host acknowledged a different save slot.",
								}),
						)
						.otherwise((outcome) => Effect.succeed(outcome));
					Deferred.doneUnsafe(hostWrite.result, settlementFx);
				},
			)
			.with(
				{
					kind: "view-ack",
				},
				({ publicationId }) => publication?.acknowledgeFn(publicationId),
			)
			.with(
				{
					kind: "view-resync",
				},
				({ failedPublicationId }) => publication?.resyncFn(failedPublicationId),
			)
			.with(
				{
					kind: "interaction-target",
				},
				({ payload }) => {
					if (lifecycle === "active") interaction?.setTargetFn(payload);
				},
			)
			.with(
				{
					kind: "request",
				},
				(message) => {
					if (message.requestId <= lastRequestId) {
						rejectFn(message, {
							code: "duplicate-request",
							message: "The request ID has already been admitted.",
						});
						return;
					}
					lastRequestId = message.requestId;
					const op = message.operation.op;
					if (op === "session.open") {
						if (sessionId !== null) {
							rejectFn(message, {
								code: "duplicate-request",
								message: "This Worker already owns a session.",
							});
							return;
						}
						sessionId = message.sessionId;
					} else if (!openReady && op !== "session.close" && op !== "request.cancel") {
						rejectFn(message, {
							code: "not-active",
							message: "The session is not open.",
						});
						return;
					}
					const admissionError = readLifecycleAdmissionFn(lifecycle, op);
					if (admissionError !== null) {
						rejectFn(message, admissionError);
						return;
					}
					const ordinary = !controlFn(op);
					if (ordinary && ordinaryCount >= GameWorkerLimits.maxPendingRequests) {
						rejectFn(message, {
							code: "too-many-requests",
							message: "The Worker request queue is full.",
						});
						return;
					}
					if (publication !== null && session !== null) {
						const detail = publication.readDetailFn();
						const originError = readGameWorkerOriginErrorFn({
							operation: message.operation,
							context: {
								boardEpoch: publication.readBoardEpochFn(),
								currentSpace: session.getSnapshotFn().currentSpace,
								detailWatchId: detail.watchId,
								detailOwnerItemId: detail.ownerItemId,
							},
						});
						if (originError !== null) {
							rejectFn(message, originError);
							return;
						}
					}
					const request: PendingRequest = {
						message,
						ordinary,
						phase: "queued",
						fiber: null,
					};
					requests.set(message.requestId, request);
					// biome-ignore lint/plugin/review-if-heavy-block: Request admission checks and the choice of dispatch owner happen before accounting. Only ordinary requests enter the serialized queue.
					if (ordinary) {
						ordinaryCount += 1;
						queue.push(request);
						startNextFn();
					} else {
						if (op === "session.open") opening = request;
						request.fiber = runFn(executeFx(request));
						if (op === "session.open")
							// Close/freeze must retain the bootstrap join until its fiber actually exits.
							request.fiber.addObserver(() => {
								if (opening === request) opening = null;
							});
					}
				},
			)
			.otherwise(() =>
				freezeFn({
					code: "invalid-message",
					message: "The host sent a Worker-only message.",
				}),
			);
	};
	const disposeFx = closeFx("discard").pipe(
		Effect.asVoid,
		Effect.ensuring(Scope.close(ownerScope, Exit.void)),
	);
	yield* Effect.addFinalizer(() => disposeFx.pipe(Effect.catchCause(() => Effect.void)));
	return {
		receiveFn,
		transportErrorFn,
		disposeFx,
	};
});
