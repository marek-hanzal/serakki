// long-file: 431 lines; one serialized Game lifetime owner: every operation is a transition over the same state, FIFO queue and close/retire flags, and splitting them would scatter the single-writer invariant.
import { Cause, Deferred, Effect, Exit, Option, Queue, Result } from "effect";
import { match } from "ts-pattern";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { type CriticalGameLifecycleOperation } from "~/playable-game/type/CriticalGameLifecycleOperation";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { type GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { type GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";

export namespace createGameEngineResourceServiceFx {
	export interface Dependencies {
		readonly clearSaveFx: (key: GameSaveStorage.Key) => Effect.Effect<void, unknown>;
		/** Owns package-identity validation and rollback of a partially created Game. */
		readonly createResourceFx: (
			packageId: string,
		) => Effect.Effect<InstalledGameEngineResource, unknown>;
	}
}

type State = GameEngineResourceFx.State;
const IdleState: State = {
	_tag: "Idle",
};
const ClosedState: State = {
	_tag: "Closed",
};
const retiredMessage = "The renderer Game owner is retired.";
const closedMessage = "The renderer Game owner is closed.";
const staleResourceMessage = "Game Engine operation requires the exact active Game.";
const recoveryMessage = "Game save recovery requires an exact verified bootstrap save failure.";

const readCauseErrorFn = (cause: Cause.Cause<unknown>) =>
	Option.getOrElse(readExactCauseFailureFn(cause), () => cause);

const failFx = (message: string) => Effect.fail(new Error(message));

/**
 * Creates the sole installed Game lifetime owner for one renderer root.
 *
 * One worker fiber drains a FIFO queue; each admitted operation runs
 * uninterruptibly and is the only writer of `state` while it runs. No
 * operation calls back into the owner, so ordering is exactly admission order.
 * A creation that never settles stalls every later operation, settled read and
 * Scope teardown; nothing bounds it.
 */
export const createGameEngineResourceServiceFx = Effect.fn("createGameEngineResourceServiceFx")(
	({ clearSaveFx, createResourceFx }: createGameEngineResourceServiceFx.Dependencies) =>
		Effect.gen(function* () {
			const queue = yield* Queue.unbounded<Effect.Effect<void>>();
			let state: State = IdleState;
			// Set synchronously by the caller: closing refuses later opens, retired refuses all later work.
			let closing = false;
			let retired = false;
			let closed: Deferred.Deferred<GameEngineResourceFx.CloseResult> | undefined;
			let retirement: Deferred.Deferred<void, unknown> | undefined;
			yield* Effect.forkScoped(Effect.forever(Effect.flatten(Queue.take(queue))));

			let pending = 0;
			const enqueueFn = <A, E>(operationFx: Effect.Effect<A, E>) => {
				const done = Deferred.makeUnsafe<A, E>();
				pending += 1;
				Queue.offerUnsafe(
					queue,
					Effect.exit(Effect.uninterruptible(operationFx)).pipe(
						Effect.flatMap((exit) => {
							pending -= 1;
							return Deferred.done(done, exit);
						}),
						Effect.asVoid,
					),
				);
				return done;
			};
			const submitFx = <A>(
				operationFx: Effect.Effect<A, unknown>,
				refusalFn: () => string | null = () => null,
			): Effect.Effect<A, unknown> => {
				const admitFx = Effect.suspend(() =>
					retired ? failFx(retiredMessage) : operationFx,
				);
				return Effect.suspend(() => {
					const refusal = retired ? retiredMessage : refusalFn();
					return refusal === null ? Deferred.await(enqueueFn(admitFx)) : failFx(refusal);
				});
			};

			/** Publishes the sticky fail-stop; the resource keeps its first critical failure. */
			const failStopFn = (
				resource: InstalledGameEngineResource,
				operation: CriticalGameLifecycleOperation,
				cause: Cause.Cause<unknown>,
				frozen: boolean,
			) => {
				const error = resource.markCriticalFailureFn(operation, readCauseErrorFn(cause));
				state = {
					_tag: "Broken",
					error,
					frozen: frozen ? resource : null,
					cause,
				};
				return error;
			};
			const settleFx = (
				resource: InstalledGameEngineResource,
				operation: CriticalGameLifecycleOperation,
				stepFn: () => Effect.Effect<void, unknown>,
				frozen = false,
			) =>
				Effect.exit(Effect.suspend(stepFn)).pipe(
					Effect.flatMap((exit) => {
						if (Exit.isFailure(exit))
							return Effect.fail(failStopFn(resource, operation, exit.cause, frozen));
						state = IdleState;
						return Effect.void;
					}),
				);
			const releaseFx = (resource: InstalledGameEngineResource) =>
				settleFx(resource, "game-leave", () => resource.game.disposeFx, true);
			// Disposal joins accepted autosave writes before the save is cleared.
			const resetFx = (resource: InstalledGameEngineResource) =>
				settleFx(resource, "game-reset", () =>
					resource.game.disposeWithoutSaveFx.pipe(
						Effect.andThen(() => clearSaveFx(resource.game.saveKey)),
					),
				);
			/** Admits work only for the exact current state; a fail-stop answers every request. */
			const requireFx = (acceptFn: (current: State) => boolean, message: string) =>
				Effect.suspend(() => {
					const current = state;
					if (current._tag === "Broken") return Effect.fail(current.error);
					return acceptFn(current) ? Effect.void : failFx(message);
				});
			const requireActiveFx = (resource: InstalledGameEngineResource) =>
				requireFx(
					(current) => current._tag === "Active" && current.resource === resource,
					staleResourceMessage,
				);
			const requireFailedFx = (
				failure: GameEngineResourceFx.BootstrapFailure,
				message: string,
			) =>
				requireFx(
					(current) => current._tag === "Failed" && current.failure === failure,
					message,
				);

			const createFx = (packageId: string) =>
				Effect.gen(function* () {
					const exit = yield* Effect.exit(
						Effect.suspend(() => createResourceFx(packageId)),
					);
					if (Exit.isSuccess(exit)) {
						state = {
							_tag: "Active",
							resource: exit.value,
						};
						// A late result stays owned here; the next queued close, retirement or shutdown settles it.
						if (retired) return yield* failFx(retiredMessage);
						return exit.value;
					}
					const failure = Option.getOrUndefined(readExactCauseFailureFn(exit.cause));
					if (failure instanceof CriticalGameLifecycleError)
						state = {
							_tag: "Broken",
							error: failure,
							frozen: null,
							cause: exit.cause,
						};
					else if (!Cause.hasInterruptsOnly(exit.cause))
						state = {
							_tag: "Failed",
							failure: {
								packageId,
								cause: exit.cause,
							},
						};
					return yield* Effect.failCause(exit.cause);
				});

			const openOperationFx = (packageId: string, fresh: boolean) =>
				Effect.suspend(() =>
					match(state)
						.returnType<Effect.Effect<InstalledGameEngineResource, unknown>>()
						.with(
							{
								_tag: "Broken",
							},
							({ error }) => Effect.fail(error),
						)
						.with(
							{
								_tag: "Failed",
							},
							({ failure }) => Effect.failCause(failure.cause),
						)
						.with(
							{
								_tag: "Closed",
							},
							() => failFx(closedMessage),
						)
						.with(
							{
								_tag: "Active",
							},
							({ resource }) => {
								if (resource.game.directory.packageId !== packageId)
									return releaseFx(resource).pipe(
										Effect.andThen(createFx(packageId)),
									);
								if (!fresh) return Effect.succeed(resource);
								return resetFx(resource).pipe(Effect.andThen(createFx(packageId)));
							},
						)
						.with(
							{
								_tag: "Idle",
							},
							() =>
								(fresh
									? clearSaveFx({
											packageId,
										})
									: Effect.void
								).pipe(Effect.andThen(createFx(packageId))),
						)
						.exhaustive(),
				);

			/** `engaged`: a Game existed or an operation was admitted when close was requested. */
			const closeOperationFx = (engaged: boolean) =>
				Effect.suspend(() =>
					match(state)
						.returnType<Effect.Effect<GameEngineResourceFx.CloseResult>>()
						.with(
							{
								_tag: "Broken",
							},
							({ error }) =>
								Effect.succeed({
									type: "finalization-failed",
									cause: error,
								}),
						)
						.with(
							{
								_tag: "Active",
							},
							({ resource }) =>
								releaseFx(resource).pipe(
									Effect.as<GameEngineResourceFx.CloseResult>({
										type: "saved",
									}),
									Effect.catchCause((cause) =>
										Effect.succeed({
											type: "finalization-failed" as const,
											cause: readCauseErrorFn(cause),
										}),
									),
								),
						)
						.otherwise(() =>
							Effect.succeed({
								type: engaged ? "ended" : "none",
							}),
						),
				).pipe(
					Effect.tap((result) =>
						Effect.sync(() => {
							if (result.type !== "finalization-failed") state = ClosedState;
						}),
					),
				);

			/** Discards the current or frozen Game without saving; a failure stays the exact Cause. */
			const discardFx = (resource: InstalledGameEngineResource | null) =>
				Effect.gen(function* () {
					if (resource === null) return;
					const exit = yield* Effect.exit(
						Effect.suspend(() => resource.game.disposeWithoutSaveFx),
					);
					if (Exit.isFailure(exit)) {
						failStopFn(resource, "engine-ownership", exit.cause, false);
						return yield* Effect.failCause(exit.cause);
					}
					state = ClosedState;
				});

			const retireOperationFx = Effect.suspend(() =>
				match(state)
					.with(
						{
							_tag: "Broken",
						},
						({ frozen }) => discardFx(frozen),
					)
					.with(
						{
							_tag: "Active",
						},
						({ resource }) => discardFx(resource),
					)
					.otherwise(() =>
						Effect.sync(() => {
							state = ClosedState;
						}),
					),
			);

			/** Final save at Scope disposal, then discard of any frozen Game before host cleanup. */
			const shutdownOperationFx = (brokenBefore: boolean) =>
				Effect.gen(function* () {
					const current = state;
					if (current._tag === "Active") yield* Effect.exit(releaseFx(current.resource));
					const broken = state;
					if (broken._tag !== "Broken") return;
					const discardExit = yield* Effect.exit(discardFx(broken.frozen));
					// A typed final-save rejection stays observable here; defects of unsettled work reach Scope disposal.
					const saveCause =
						brokenBefore || !Cause.hasDies(broken.cause) ? undefined : broken.cause;
					const discardCause = Exit.isFailure(discardExit)
						? discardExit.cause
						: undefined;
					const cause =
						saveCause !== undefined && discardCause !== undefined
							? Cause.combine(saveCause, discardCause)
							: (saveCause ?? discardCause);
					if (cause !== undefined) return yield* Effect.failCause(cause);
				});

			yield* Effect.addFinalizer(() =>
				Effect.suspend(() => {
					// A later retirement joins this shutdown instead of queueing behind a stopped worker.
					retirement ??= enqueueFn<void, unknown>(
						shutdownOperationFx(state._tag === "Broken"),
					);
					retired = true;
					return Deferred.await(retirement);
				}).pipe(
					Effect.catchCause((cause) => {
						const error = Cause.findError(cause);
						if (Result.isFailure(error)) return Effect.failCause(error.failure);
						// Scope cleanup promotes typed rejection without dropping a mixed Cause's sibling defects.
						return Effect.die(readCauseErrorFn(cause));
					}),
				),
			);

			return {
				currentFx: Effect.sync(() => state),
				settledFx: Effect.suspend(() => {
					const readFx = Effect.sync(() => state);
					// Retirement or shutdown is the last admitted operation; its failure is already in state.
					if (retirement !== undefined)
						return Effect.exit(Deferred.await(retirement)).pipe(Effect.andThen(readFx));
					// With nothing admitted the snapshot is already settled.
					return pending === 0 ? readFx : Deferred.await(enqueueFn(readFx));
				}),
				openFx: ({ packageId, fresh = false }) =>
					submitFx(openOperationFx(packageId, fresh), () =>
						closing ? closedMessage : null,
					),
				releaseFx: (resource) =>
					submitFx(requireActiveFx(resource).pipe(Effect.andThen(releaseFx(resource)))),
				resetFx: (resource) =>
					submitFx(requireActiveFx(resource).pipe(Effect.andThen(resetFx(resource)))),
				restoreFx: ({ resource, slot }) =>
					submitFx(
						Effect.gen(function* () {
							yield* requireActiveFx(resource);
							// Rejected bytes leave the current Game untouched.
							const applyFx = yield* resource.game.prepareRestoreFx(slot);
							yield* settleFx(resource, "game-restore", () =>
								resource.game.disposeWithoutSaveFx.pipe(Effect.andThen(applyFx)),
							);
						}),
					),
				discardFailedFx: (failure) =>
					submitFx(
						Effect.gen(function* () {
							yield* requireFailedFx(
								failure,
								"Failed Game exit requires one exact failed bootstrap resource.",
							);
							const error = Option.getOrUndefined(
								readExactCauseFailureFn(failure.cause),
							);
							if (error instanceof GameSaveBootstrapError)
								return yield* failFx(
									"Verified save failures require exact save cleanup before exit.",
								);
							state = IdleState;
						}),
					),
				recoverFailedSaveFx: (failure) =>
					submitFx(
						Effect.gen(function* () {
							yield* requireFailedFx(failure, recoveryMessage);
							const error = Option.getOrUndefined(
								readExactCauseFailureFn(failure.cause),
							);
							if (
								!(error instanceof GameSaveBootstrapError) ||
								error.saveKey.packageId !== failure.packageId
							)
								return yield* failFx(recoveryMessage);
							yield* clearSaveFx(error.saveKey);
							state = IdleState;
						}),
					),
				closingFx: Effect.sync(() => closing),
				closeFx: Effect.suspend(() => {
					if (closed !== undefined) return Deferred.await(closed);
					if (retired)
						return Effect.succeed({
							type: "none",
						} as const);
					closing = true;
					closed = enqueueFn(closeOperationFx(pending > 0 || state._tag === "Active"));
					return Deferred.await(closed);
				}),
				retireFx: Effect.suspend(() => {
					retired = true;
					retirement ??= enqueueFn<void, unknown>(retireOperationFx);
					return Deferred.await(retirement);
				}),
			} satisfies GameEngineResourceFx.Service;
		}),
);
