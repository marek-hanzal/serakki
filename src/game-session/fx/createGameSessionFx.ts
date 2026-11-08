import { isMatching, match, P } from "ts-pattern";
import {
	Clock,
	Deferred,
	Effect,
	Exit,
	Fiber,
	FiberSet,
	Layer,
	ManagedRuntime,
	MutableRef,
	Scheduler,
	Scope,
	Semaphore,
} from "effect";
import * as Atom from "effect/reactivity/Atom";

import type { GameSession } from "~/game-session/type/GameSession";
import { GameSessionFatalError } from "~/game-session/error/GameSessionFatalError";
import { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";
import { createGameSessionTransitionSubscriptionsFx } from "~/game-session/fx/createGameSessionTransitionSubscriptionsFx";
import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";
import { RuntimeSaveLayerFx } from "~/game-persistence/layer/RuntimeSaveLayerFx";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import { GameSessionLayerFx } from "~/game-session/layer/GameSessionLayerFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { RuntimeStoreObservationFx } from "~/game-runtime/context/RuntimeStoreObservationFx";

export namespace createGameSessionFx {
	export interface Props<SaveError = unknown> {
		config: GameConfig;
		state?: StateSchema.Type;
		tickIntervalMs?: number;
		startPaused?: boolean;
		speedUpMultiplier?: number;
		cheatsEnabledFx?: Effect.Effect<boolean>;
		save?: {
			intervalMs?: number;
			isEnabledFn?: () => boolean;
			writeFx: (
				state: StateSchema.Type,
				metadata: RuntimeSaveFx.Metadata,
			) => Effect.Effect<void, SaveError, never>;
		};
	}
}

type SessionLifecycle =
	| {
			readonly type: "running";
	  }
	| {
			readonly type: "disposing";
			readonly result: Deferred.Deferred<void, unknown>;
	  }
	| {
			readonly type: "frozen";
	  }
	| {
			readonly type: "disposed";
	  };

type DisposeClaim =
	| {
			readonly type: "complete";
	  }
	| {
			readonly type: "await";
			readonly result: Deferred.Deferred<void, unknown>;
	  }
	| {
			readonly type: "run";
			readonly result: Deferred.Deferred<void, unknown>;
	  };

type CommandClaim<Result, Error> =
	| {
			readonly type: "reject";
			readonly error: GameSessionNotRunningError;
	  }
	| {
			readonly type: "run";
			readonly fiber: Fiber.Fiber<Result, Error>;
	  };

interface GameSessionFatalSignal {
	readonly getSnapshotFn: () => GameSessionFatalError | null;
	readonly reportFn: (
		source: GameSessionFatalError.Source,
		cause: unknown,
		beforePublishFn: () => void,
	) => {
		readonly error: GameSessionFatalError;
		readonly published: boolean;
	};
	readonly subscribeFn: (listenerFn: () => void) => () => void;
}

/** Small synchronous first-failure signal so bootstrap-time failures cannot be lost. */
const createGameSessionFatalSignalFx = Effect.fnUntraced(
	function* (): Effect.fn.Return<GameSessionFatalSignal> {
		let snapshot: GameSessionFatalError | null = null;
		const listeners = new Set<() => void>();

		return {
			getSnapshotFn: () => snapshot,
			reportFn: (source, cause, beforePublishFn) => {
				if (snapshot !== null) {
					return {
						error: snapshot,
						published: false,
					};
				}

				snapshot =
					cause instanceof GameSessionFatalError
						? cause
						: new GameSessionFatalError({
								source,
								cause,
							});
				beforePublishFn();
				for (const listenerFn of [
					...listeners,
				]) {
					try {
						listenerFn();
					} catch {
						// The session is already frozen; one observer cannot hide the fatal
						// snapshot from later exact-resource observers.
					}
				}
				return {
					error: snapshot,
					published: true,
				};
			},
			subscribeFn: (listenerFn) => {
				listeners.add(listenerFn);
				return () => {
					listeners.delete(listenerFn);
				};
			},
		};
	},
);

/**
 * Creates one long-lived engine session shared by commands, Tick, save and event consumers.
 * The session owns its child runtime and scopes from bootstrap through joined disposal.
 */
export const createGameSessionFx = Effect.fn("createGameSessionFx")(
	<SaveError>({
		config,
		state,
		tickIntervalMs,
		startPaused,
		speedUpMultiplier,
		cheatsEnabledFx,
		save,
	}: createGameSessionFx.Props<SaveError>) =>
		Effect.uninterruptibleMask((restoreFx) =>
			Effect.gen(function* () {
				const clock = yield* Clock.Clock;
				const hostScheduler = yield* Scheduler.Scheduler;
				const identityFx = yield* RuntimeIdentityFx;
				const tickClockFx = yield* TickClockFx;
				const storeObservation = yield* RuntimeStoreObservationFx;
				const hostLayer = Layer.mergeAll(
					Layer.succeed(Clock.Clock, clock),
					Layer.succeed(Scheduler.Scheduler, hostScheduler),
					Layer.succeed(RuntimeIdentityFx, identityFx),
					Layer.succeed(TickClockFx, tickClockFx),
					Layer.succeed(RuntimeStoreObservationFx, storeObservation),
				);
				const ownerScope = yield* Scope.make();
				const lifecycle = MutableRef.make<SessionLifecycle>({
					type: "running",
				});
				const fatalSignal = yield* createGameSessionFatalSignalFx();
				let quiesceFatalSessionFn = () => undefined;
				let fatalQuiesceStarted = false;
				const failStopFn = (source: GameSessionFatalError.Source, cause: unknown) => {
					const publication = fatalSignal.reportFn(source, cause, () => {
						if (MutableRef.get(lifecycle).type === "running") {
							MutableRef.set(lifecycle, {
								type: "frozen",
							});
						}
						quiesceFatalSessionFn();
					});
					return publication.error;
				};
				const sessionLayer = GameSessionLayerFx({
					config,
					state,
					intervalMs: tickIntervalMs,
					startPaused,
					speedUpMultiplier,
					cheatsEnabledFx,
					onFatalErrorFn: (cause) => failStopFn("tick", cause),
				});
				const saveLayer =
					save === undefined
						? Layer.succeed(RuntimeSaveFx, {
								discard: Effect.void,
								saveSnapshotFx: () => Effect.void,
								flush: Effect.void,
							})
						: RuntimeSaveLayerFx({
								intervalMs: save.intervalMs,
								isEnabledFn: save.isEnabledFn,
								onFatalErrorFn: (cause) => failStopFn("autosave", cause),
								saveFx: save.writeFx,
							}).pipe(Layer.provide(sessionLayer));
				// The child owns its Scope; only these host capabilities cross construction,
				// so hydration, later commands and background fibers share their exact instances.
				const managed = ManagedRuntime.make(
					Layer.merge(sessionLayer, saveLayer).pipe(Layer.provideMerge(hostLayer)),
				);
				yield* Scope.addFinalizer(ownerScope, managed.disposeEffect);

				const initializeFx = Effect.gen(function* () {
					const runManagedFx = <Result, Error>(
						effect: Effect.Effect<Result, Error, GameSession.Services>,
					) =>
						Effect.uninterruptibleMask((restoreFx) =>
							// The first delegate also constructs the cold Layer before its
							// retained Context can provide the host scheduler.
							Effect.sync(() =>
								managed.runFork(effect, {
									scheduler: hostScheduler,
								}),
							).pipe(
								Effect.flatMap((delegate) =>
									// Attach caller cancellation before it can escape acquisition.
									// Joining preserves Cause and settles accepted masked writes.
									restoreFx(Fiber.join(delegate)).pipe(
										Effect.onInterrupt(() => Fiber.interrupt(delegate)),
									),
								),
							),
						);
					const sessionScope = yield* Scope.fork(ownerScope, "sequential");
					const commandScope = yield* Scope.fork(ownerScope, "sequential");
					const transitionSubscriptions = yield* runManagedFx(
						createGameSessionTransitionSubscriptionsFx((cause) =>
							failStopFn("subscription", cause),
						).pipe(Scope.provide(sessionScope)),
					);
					const committedTransitions = yield* runManagedFx(CommittedTransitionsFx);
					const committedTransitionSubscriptionAtom = Atom.subscriptionRef(
						committedTransitions.ref,
					);
					const committedTransitionAtom: Atom.Atom<CommittedTransitionSchema.Type> =
						Atom.readable((get) => get(committedTransitionSubscriptionAtom));
					const runCommandFn = yield* runManagedFx(
						FiberSet.makeRuntime<GameSession.Services>().pipe(
							Scope.provide(commandScope),
						),
					);
					const lifecycleLock = yield* Semaphore.make(1);

					const flushSaveFx = runManagedFx(
						RuntimeSaveFx.pipe(Effect.flatMap((service) => service.flush)),
					);
					const discardSaveFx = runManagedFx(
						RuntimeSaveFx.pipe(Effect.flatMap((service) => service.discard)),
					);
					const stopGameLoopFx = runManagedFx(
						GameLoopFx.pipe(Effect.flatMap((service) => service.stop)),
					);
					const stopCommandsFx = Scope.close(commandScope, Exit.void);
					const stopTransitionSubscriptionsFx = Scope.close(sessionScope, Exit.void);
					const releaseSessionFx = Scope.close(ownerScope, Exit.void);
					let fatalQuiescenceFiber: Fiber.Fiber<void, unknown> | null = null;
					quiesceFatalSessionFn = () => {
						if (fatalQuiesceStarted) return;
						fatalQuiesceStarted = true;
						fatalQuiescenceFiber = managed.runFork(
							// Freeze and first-failure publication stay synchronous. Defer Scope
							// closure out of the failing callback so an already-committed sibling
							// notification can settle without reentrant listener teardown.
							Effect.yieldNow.pipe(
								Effect.andThen(stopGameLoopFx),
								Effect.andThen(stopCommandsFx),
								Effect.andThen(stopTransitionSubscriptionsFx),
							),
							{
								scheduler: hostScheduler,
							},
						);
					};
					if (fatalSignal.getSnapshotFn() !== null) quiesceFatalSessionFn();

					const claimDisposeFx = lifecycleLock.withPermits(1)(
						Effect.gen(function* () {
							const current = MutableRef.get(lifecycle);
							return yield* match(current)
								.with(
									{
										type: "disposed",
									},
									() =>
										Effect.succeed<DisposeClaim>({
											type: "complete",
										}),
								)
								.with(
									{
										type: "disposing",
									},
									(current) =>
										Effect.succeed<DisposeClaim>({
											type: "await",
											result: current.result,
										}),
								)
								.with(
									{
										type: P.union("running", "frozen"),
									},
									() =>
										Effect.gen(function* () {
											const result = yield* Deferred.make<void, unknown>();
											MutableRef.set(lifecycle, {
												type: "disposing",
												result,
											});
											return {
												type: "run",
												result,
											} satisfies DisposeClaim;
										}),
								)
								.exhaustive();
						}),
					);

					const disposeWithSaveModeFx = (saveMode: "flush" | "discard") =>
						Effect.uninterruptibleMask((restoreFx) =>
							Effect.gen(function* () {
								const claim = yield* claimDisposeFx;
								return yield* match(claim)
									.with(
										{
											type: "complete",
										},
										() => Effect.void,
									)
									.with(
										{
											type: "await",
										},
										(claim) => restoreFx(Deferred.await(claim.result)),
									)
									.with(
										{
											type: "run",
										},
										(claim) =>
											Effect.gen(function* () {
												/**
												 * Quiesce every runtime producer before observing the final
												 * save. Reordering flush ahead of command-scope closure can
												 * persist a snapshot while an admitted command is still committing.
												 */
												const attempt = stopGameLoopFx.pipe(
													Effect.andThen(stopCommandsFx),
													Effect.andThen(
														saveMode === "discard"
															? discardSaveFx
															: flushSaveFx,
													),
													Effect.andThen(releaseSessionFx),
												);
												const exit = yield* Effect.exit(attempt);
												yield* lifecycleLock.withPermits(1)(
													Effect.sync(() => {
														MutableRef.set(lifecycle, {
															type: Exit.isSuccess(exit)
																? "disposed"
																: "frozen",
														});
													}),
												);
												yield* Deferred.done(claim.result, exit);
												if (Exit.isFailure(exit))
													return yield* Effect.failCause(exit.cause);
											}),
									)
									.exhaustive();
							}),
						);

					const runFx = <Result, CommandError, Requirements extends GameSession.Services>(
						effect: Effect.Effect<Result, CommandError, Requirements>,
					): Effect.Effect<Result, CommandError | GameSessionNotRunningError, never> =>
						Effect.uninterruptibleMask((restoreFx) =>
							Effect.sync((): CommandClaim<Result, CommandError> => {
								const current = MutableRef.get(lifecycle);
								if (current.type !== "running") {
									return {
										type: "reject",
										error: new GameSessionNotRunningError({
											message:
												current.type === "disposed"
													? "Game session is disposed."
													: "Game session is shutting down.",
											state: current.type,
										}),
									};
								}

								return {
									type: "run",
									fiber: runCommandFn(effect),
								};
							}).pipe(
								Effect.flatMap(
									(
										claim,
									): Effect.Effect<
										Result,
										CommandError | GameSessionNotRunningError,
										never
									> => {
										if (
											isMatching(
												{
													type: "reject",
												},
												claim,
											)
										)
											return Effect.fail(claim.error);

										return restoreFx(Fiber.join(claim.fiber)).pipe(
											Effect.onInterrupt(() => Fiber.interrupt(claim.fiber)),
										);
									},
								),
							),
						);
					const openSubscriptionFn = (
						effect: Effect.Effect<
							createGameSessionTransitionSubscriptionsFx.Cleanup,
							never,
							never
						>,
					) => {
						// Admit new observers only while the session can still publish commands.
						if (MutableRef.get(lifecycle).type !== "running") return () => undefined;
						const cleanup = managed.runSync(effect);
						let closed = false;

						return () => {
							if (closed || MutableRef.get(lifecycle).type === "disposed") return;
							closed = true;
							managed.runSync(cleanup.close);
						};
					};
					const readFn = <Result, ReadError, Requirements extends GameSession.Services>(
						effect: Effect.Effect<Result, ReadError, Requirements>,
					): Exit.Exit<Result, ReadError | GameSessionNotRunningError> => {
						const current = MutableRef.get(lifecycle);
						if (current.type !== "running") {
							return Exit.fail(
								new GameSessionNotRunningError({
									message:
										current.type === "disposed"
											? "Game session is disposed."
											: "Game session is shutting down.",
									state: current.type,
								}),
							);
						}
						// Initialization above has already built this context. Reading it directly
						// keeps layer construction errors out of a live query's error channel.
						const context = managed.cachedContext;
						if (context === undefined) {
							return Exit.die(new Error("Game session context is unavailable."));
						}
						return Effect.runSyncExitWith(context)(effect);
					};

					return {
						disposeFx: disposeWithSaveModeFx("flush"),
						disposeWithoutSaveFx: disposeWithSaveModeFx("discard"),
						flushSaveFx,
						committedTransitionAtom,
						failStopFn,
						getFatalErrorFn: fatalSignal.getSnapshotFn,
						awaitFatalQuiescenceFx: Effect.suspend(() =>
							fatalQuiescenceFiber === null
								? Effect.void
								: Fiber.await(fatalQuiescenceFiber).pipe(Effect.asVoid),
						),
						getSnapshotFn: () => committedTransitions.readUnsafeFn().runtime,
						getTransitionSnapshotFn: committedTransitions.readUnsafeFn,
						readFn,
						runFx,
						runFn: (effect) => Effect.runPromise(runFx(effect)),
						subscribeFn: (listenerFn) =>
							openSubscriptionFn(transitionSubscriptions.subscribeFx(listenerFn)),
						subscribeTransitionsFn: (listenerFn) =>
							openSubscriptionFn(
								transitionSubscriptions.subscribeTransitionsFx(listenerFn),
							),
						subscribeEventsFn: (listenerFn) =>
							openSubscriptionFn(
								transitionSubscriptions.subscribeEventsFx(listenerFn),
							),
						subscribeFatalErrorFn: fatalSignal.subscribeFn,
					} satisfies GameSession;
				});

				return yield* restoreFx(initializeFx).pipe(
					Effect.onExit((exit) =>
						Exit.isFailure(exit) ? Scope.close(ownerScope, exit) : Effect.void,
					),
				);
			}),
		),
);
