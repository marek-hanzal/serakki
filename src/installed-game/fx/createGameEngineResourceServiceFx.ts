import { match } from "ts-pattern";
import {
	Cause,
	Deferred,
	Effect,
	Exit,
	Fiber,
	Option,
	Ref,
	Result,
	Scope,
	Semaphore,
} from "effect";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { GameEngineLease } from "~/installed-game/service/GameEngineLease";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { type GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { type acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
interface AcquisitionOwner {
	readonly packageId: string;
	/** Native-close claims that keep provisional acquisition alive across navigation. */
	readonly closeClaims: Set<symbol>;
	/** Scoped acquisition callers currently borrowing this exact result. */
	readonly consumers: Set<symbol>;
	readonly result: Deferred.Deferred<InstalledGameEngineResource, unknown>;
	fiber: Fiber.Fiber<InstalledGameEngineResource, unknown> | undefined;
	resource: InstalledGameEngineResource | undefined;
	/** Rollback may finish before cancellation joins the acquisition fiber. */
	cleanupExit: Exit.Exit<void, unknown> | undefined;
}

interface LeaseRecord {
	readonly owner: AcquisitionOwner | undefined;
	readonly token: symbol;
}

interface NativeCloseAdmission {
	/** Undefined while the initial provisional claim is still settling. Null admits close without a Game. */
	resource: InstalledGameEngineResource | null | undefined;
}

interface Cancellation {
	readonly owner: AcquisitionOwner;
	readonly completion: Deferred.Deferred<void, CriticalGameLifecycleError>;
	/** Original cleanup settlement, captured before publishing the canonical ownership error. */
	exit: Exit.Exit<void, unknown> | undefined;
}

interface Finalization {
	readonly resource: InstalledGameEngineResource;
	readonly operation: "release" | "reset" | "restore";
	readonly completion: Deferred.Deferred<void, CriticalGameLifecycleError>;
	/** Exact operation settlement; the public critical error may predate this disposal. */
	exit: Exit.Exit<void, unknown> | undefined;
}

interface FailedSaveRecovery {
	readonly failure: GameEngineResourceFx.BootstrapFailure;
	readonly error: GameSaveBootstrapError;
	readonly completion: Deferred.Deferred<void, unknown>;
}

type GameEngineResourceServiceState =
	| {
			readonly _tag: "Idle";
			readonly lastFinalized: InstalledGameEngineResource | undefined;
	  }
	| {
			readonly _tag: "Acquiring";
			readonly owner: AcquisitionOwner;
	  }
	| {
			readonly _tag: "Provisional";
			/** Fully created, but not yet adopted by the package route. */
			readonly owner: AcquisitionOwner;
			readonly resource: InstalledGameEngineResource;
	  }
	| {
			readonly _tag: "Cancelling";
			readonly cancellation: Cancellation;
	  }
	| {
			readonly _tag: "Active";
			readonly resource: InstalledGameEngineResource;
	  }
	| {
			readonly _tag: "Finalizing";
			readonly finalization: Finalization;
	  }
	| {
			readonly _tag: "BootstrapFailed";
			readonly failure: GameEngineResourceFx.BootstrapFailure;
	  }
	| {
			readonly _tag: "RecoveringFailedSave";
			readonly recovery: FailedSaveRecovery;
	  }
	| {
			readonly _tag: "OwnershipFailed";
			readonly error: CriticalGameLifecycleError;
			/**
			 * Present when ownership failed after a terminal operation started.
			 * Controlled close may only observe that exact settled result.
			 */
			readonly finalization: Finalization | undefined;
			/** Retained acquisition/cancellation cleanup result; later cleanup observes it without retry. */
			readonly cleanupExit?: Exit.Exit<void, unknown>;
	  };

export namespace createGameEngineResourceServiceFx {
	export interface Dependencies {
		readonly clearSaveFx: (key: GameSaveStorage.Key) => Effect.Effect<void, unknown, never>;
		/**
		 * Creates the resource and reports its own rollback through the supplied port.
		 * This service is the sole lifecycle lock owner.
		 */
		readonly createResourceFx: (
			packageId: string,
			recordCleanupExitFx: acquireGameEngineResourceFx.RecordCleanupExitFx,
		) => Effect.Effect<InstalledGameEngineResource, unknown, never>;
	}
}

type ClaimDecision =
	| {
			readonly _tag: "None";
	  }
	| {
			readonly _tag: "Resource";
			readonly resource: InstalledGameEngineResource;
	  }
	| {
			readonly _tag: "WaitCancellation";
			readonly completion: Deferred.Deferred<void, CriticalGameLifecycleError>;
	  }
	| {
			readonly _tag: "Owner";
			readonly owner: AcquisitionOwner;
			readonly token: symbol;
	  };

/**
 * Creates the sole serialized Game lifecycle state machine for one renderer root.
 *
 * Acquisition, cancellation, finalization and recovery are private operations
 * over this one state Ref, semaphore and operation Scope. Decisions are made
 * under the lock; slow work and completion waits execute after releasing it.
 */
export const createGameEngineResourceServiceFx = Effect.fn("createGameEngineResourceServiceFx")(
	(dependencies: createGameEngineResourceServiceFx.Dependencies) =>
		Effect.gen(function* () {
			const lifecycle = yield* Semaphore.make(1);
			const operationScope = yield* Scope.make();
			const stateRef = yield* Ref.make<GameEngineResourceServiceState>({
				_tag: "Idle",
				lastFinalized: undefined,
			});
			const leaseRecords = new WeakMap<GameEngineLease, LeaseRecord>();
			let retired = false;
			let nativeClose: NativeCloseAdmission | undefined;
			let retirementFiber: Fiber.Fiber<void, unknown> | undefined;

			const withLifecycleLockFx = Effect.fn("GameEngineResourceFx.withLifecycleLockFx")(
				<Result, Error, Requirements>(effect: Effect.Effect<Result, Error, Requirements>) =>
					lifecycle.withPermits(1)(effect),
			);

			const { clearSaveFx, createResourceFx } = dependencies;
			const disposeForReleaseFx = Effect.fn("GameEngineResourceFx.disposeForReleaseFx")(
				(resource: InstalledGameEngineResource) =>
					Effect.suspend(() =>
						retired ? resource.game.disposeWithoutSaveFx : resource.game.disposeFx,
					),
			);

			const completeFinalizationFx = Effect.fn(
				"GameEngineFinalizationFx.completeFinalizationFx",
			)((finalization: Finalization, exit: Exit.Exit<void, CriticalGameLifecycleError>) =>
				withLifecycleLockFx(
					Effect.gen(function* () {
						const state = yield* Ref.get(stateRef);
						if (state._tag === "Finalizing" && state.finalization === finalization) {
							yield* Ref.set(
								stateRef,
								Exit.isSuccess(exit)
									? {
											_tag: "Idle",
											lastFinalized: finalization.resource,
										}
									: {
											_tag: "OwnershipFailed",
											error: Option.getOrThrow(
												readExactCauseFailureFn(exit.cause),
											),
											finalization,
										},
							);
						}
						yield* Deferred.done(finalization.completion, exit);
					}),
				),
			);

			const canonicalFinalizationExitFx = Effect.fn(
				"GameEngineFinalizationFx.canonicalFinalizationExitFx",
			)((finalization: Finalization, exit: Exit.Exit<void, unknown>) =>
				Effect.gen(function* () {
					if (Exit.isSuccess(exit)) return Exit.void;
					const failure = readExactCauseFailureFn(exit.cause);
					return Exit.fail(
						finalization.resource.markCriticalFailureFn(
							match(finalization.operation)
								.with("release", () => "game-leave" as const)
								.with("restore", () => "game-restore" as const)
								.with("reset", () => "game-reset" as const)
								.exhaustive(),
							Option.isSome(failure) ? failure.value : exit.cause,
						),
					);
				}),
			);

			const runFinalizationFx = Effect.fn("GameEngineFinalizationFx.runFinalizationFx")(
				(finalization: Finalization, actionFx: Effect.Effect<void, unknown, never>) =>
					actionFx.pipe(
						Effect.exit,
						Effect.tap((exit) =>
							Effect.sync(() => {
								finalization.exit = exit;
							}),
						),
						Effect.flatMap((exit) => canonicalFinalizationExitFx(finalization, exit)),
						Effect.flatMap((exit) => completeFinalizationFx(finalization, exit)),
					),
			);

			const finalizeFx = Effect.fn("GameEngineFinalizationFx.finalizeFx")(
				(
					resource: InstalledGameEngineResource,
					operation: Finalization["operation"],
					actionFx: Effect.Effect<void, unknown, never>,
					allowAlreadyFinalized: boolean,
					joinInFlightOperation = false,
				): Effect.Effect<void, unknown, never> => {
					const rejectResourceFn = () => ({
						_tag: "Failure" as const,
						cause: new Error(
							"Game Engine cleanup cannot remove a different or missing singleton resource.",
						),
					});
					const readExistingDecisionFn = (state: GameEngineResourceServiceState) =>
						match(state)
							.with(
								{
									_tag: "Idle",
								},
								({ lastFinalized }) =>
									lastFinalized === resource && allowAlreadyFinalized
										? ({
												_tag: "Done",
											} as const)
										: rejectResourceFn(),
							)
							.with(
								{
									_tag: "OwnershipFailed",
								},
								({ error, finalization }) =>
									joinInFlightOperation && finalization?.resource === resource
										? ({
												_tag: "Wait",
												completion: finalization.completion,
											} as const)
										: ({
												_tag: "Failure",
												cause: error,
											} as const),
							)
							.with(
								{
									_tag: "Finalizing",
								},
								({ finalization }) => {
									if (
										finalization.resource !== resource ||
										(finalization.operation !== operation &&
											!joinInFlightOperation)
									)
										return rejectResourceFn();
									// Separate restores can pin different bytes even for the same slot.
									if (!joinInFlightOperation && operation === "restore") {
										return {
											_tag: "Failure",
											cause: new Error(
												"A save restore is already in progress.",
											),
										} as const;
									}
									return {
										_tag: "Wait",
										completion: finalization.completion,
									} as const;
								},
							)
							.with(
								{
									_tag: "Active",
								},
								(active) =>
									active.resource === resource ? undefined : rejectResourceFn(),
							)
							.otherwise(rejectResourceFn);

					return Effect.suspend(() =>
						Effect.uninterruptibleMask((restoreFx) =>
							withLifecycleLockFx(
								Effect.gen(function* () {
									if (retired && operation !== "release") {
										return {
											_tag: "Failure" as const,
											cause: new Error("The renderer Game owner is retired."),
										};
									}
									const decision = readExistingDecisionFn(
										yield* Ref.get(stateRef),
									);
									if (decision !== undefined) return decision;
									if (retired) {
										return {
											_tag: "Failure" as const,
											cause: new Error("The renderer Game owner is retired."),
										};
									}
									const completion = yield* Deferred.make<
										void,
										CriticalGameLifecycleError
									>();
									const finalization = {
										resource,
										operation,
										completion,
										exit: undefined,
									} satisfies Finalization;
									yield* Ref.set(stateRef, {
										_tag: "Finalizing",
										finalization,
									});
									yield* Effect.forkIn(
										restoreFx(runFinalizationFx(finalization, actionFx)),
										operationScope,
									);
									return {
										_tag: "Lead",
										completion,
									} as const;
								}),
							),
						),
					).pipe(
						Effect.flatMap((decision) => {
							return match(decision)
								.with(
									{
										_tag: "Done",
									},
									() => Effect.void,
								)
								.with(
									{
										_tag: "Failure",
									},
									(decision) => Effect.fail(decision.cause),
								)
								.with(
									{
										_tag: "Lead",
									},
									{
										_tag: "Wait",
									},
									(decision) => Deferred.await(decision.completion),
								)
								.exhaustive();
						}),
					);
				},
			);

			const releaseFx: GameEngineResourceFx.Service["releaseFx"] = Effect.fn(
				"GameEngineResourceFx.releaseFx",
			)(({ allowAlreadyFinalized = false, resource }) =>
				finalizeFx(
					resource,
					"release",
					disposeForReleaseFx(resource),
					allowAlreadyFinalized,
				),
			);

			const restoreFx: GameEngineResourceFx.Service["restoreFx"] = Effect.fn(
				"GameEngineResourceFx.restoreFx",
			)(({ resource, slot }) =>
				Effect.gen(function* () {
					const applyFx = yield* resource.game.prepareRestoreFx(slot);
					yield* finalizeFx(
						resource,
						"restore",
						resource.game.disposeWithoutSaveFx.pipe(Effect.andThen(applyFx)),
						false,
					);
				}),
			);

			const resetFx: GameEngineResourceFx.Service["resetFx"] = Effect.fn(
				"GameEngineResourceFx.resetFx",
			)(({ resource }) =>
				finalizeFx(
					resource,
					"reset",
					Effect.suspend(() => resource.game.disposeWithoutSaveFx).pipe(
						Effect.andThen(Effect.suspend(() => clearSaveFx(resource.game.saveKey))),
					),
					false,
				),
			);

			const completeCancellationFx = Effect.fn(
				"GameEngineCancellationFx.completeCancellationFx",
			)((cancellation: Cancellation, exit: Exit.Exit<void, CriticalGameLifecycleError>) =>
				withLifecycleLockFx(
					Effect.gen(function* () {
						const state = yield* Ref.get(stateRef);
						if (state._tag === "Cancelling" && state.cancellation === cancellation) {
							const failure = Exit.isFailure(exit)
								? readExactCauseFailureFn(exit.cause)
								: Option.none();
							yield* Ref.set(
								stateRef,
								Exit.isSuccess(exit)
									? {
											_tag: "Idle",
											lastFinalized: undefined,
										}
									: {
											_tag: "OwnershipFailed",
											error:
												Option.isSome(failure) &&
												failure.value instanceof CriticalGameLifecycleError
													? failure.value
													: new CriticalGameLifecycleError({
															operation: "engine-ownership",
															cause: Option.isSome(failure)
																? failure.value
																: exit.cause,
														}),
											finalization: undefined,
											cleanupExit: cancellation.exit,
										},
							);
						}
						yield* Deferred.done(cancellation.completion, exit);
					}),
				),
			);

			const runCancellationFx = Effect.fn("GameEngineCancellationFx.runCancellationFx")(
				(cancellation: Cancellation) =>
					// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Joining acquisition, retaining its cleanup outcome and discarding a published provisional resource are one ordered cancellation boundary.
					Effect.gen(function* () {
						const owner = cancellation.owner;
						if (owner.fiber !== undefined) {
							yield* Fiber.interrupt(owner.fiber);
						}
						const fiberExit =
							owner.fiber === undefined
								? Exit.failCause(Cause.interrupt())
								: yield* Fiber.await(owner.fiber);
						// Acquisition can fail while discarding a partial Game before a resource
						// is published. Cancellation must retain that ownership failure.
						if (
							Exit.isFailure(fiberExit) &&
							(Cause.hasDies(fiberExit.cause) ||
								fiberExit.cause.reasons.some(
									(reason) =>
										Cause.isFailReason(reason) &&
										reason.error instanceof CriticalGameLifecycleError,
								))
						) {
							cancellation.exit =
								owner.cleanupExit ??
								(Cause.hasDies(fiberExit.cause) ? fiberExit : undefined);
							const failure = readExactCauseFailureFn(fiberExit.cause);
							return yield* Effect.fail(
								Option.isSome(failure) &&
									failure.value instanceof CriticalGameLifecycleError
									? failure.value
									: new CriticalGameLifecycleError({
											operation: "engine-ownership",
											cause: fiberExit.cause,
										}),
							);
						}
						const resource =
							owner.resource ??
							(Exit.isSuccess(fiberExit) ? fiberExit.value : undefined);
						if (resource === undefined) return;
						const disposeExit = yield* Effect.exit(
							Effect.suspend(() => resource.game.disposeWithoutSaveFx),
						);
						cancellation.exit = disposeExit;
						if (Exit.isFailure(disposeExit)) {
							const failure = readExactCauseFailureFn(disposeExit.cause);
							return yield* Effect.fail(
								resource.markCriticalFailureFn(
									"engine-ownership",
									Option.isSome(failure) ? failure.value : disposeExit.cause,
								),
							);
						}
					}).pipe(
						Effect.exit,
						Effect.flatMap((exit) => completeCancellationFx(cancellation, exit)),
					),
			);

			const beginCancellationFx = Effect.fn("GameEngineCancellationFx.beginCancellationFx")(
				(owner: AcquisitionOwner, force: boolean) =>
					Effect.uninterruptibleMask((restoreFx) =>
						withLifecycleLockFx(
							Effect.gen(function* () {
								const state = yield* Ref.get(stateRef);
								if (
									state._tag === "Cancelling" &&
									state.cancellation.owner === owner
								) {
									return state.cancellation.completion;
								}
								const exactOwner =
									(state._tag === "Acquiring" || state._tag === "Provisional") &&
									state.owner === owner;
								if (!exactOwner) return null;
								if (
									!force &&
									(owner.closeClaims.size > 0 || owner.consumers.size > 0)
								) {
									return null;
								}
								const completion = yield* Deferred.make<
									void,
									CriticalGameLifecycleError
								>();
								const cancellation = {
									owner,
									completion,
									exit: undefined,
								} satisfies Cancellation;
								yield* Ref.set(stateRef, {
									_tag: "Cancelling",
									cancellation,
								});
								yield* Effect.forkIn(
									restoreFx(runCancellationFx(cancellation)),
									operationScope,
								);
								return completion;
							}),
						),
					).pipe(
						Effect.flatMap((completion) =>
							completion === null ? Effect.void : Deferred.await(completion),
						),
					),
			);

			const releaseOwnerClaimFx = Effect.fn("GameEngineCancellationFx.releaseOwnerClaimFx")(
				(owner: AcquisitionOwner, releaseFn: () => void) =>
					withLifecycleLockFx(
						Effect.gen(function* () {
							releaseFn();
							const state = yield* Ref.get(stateRef);
							return (
								(state._tag === "Acquiring" || state._tag === "Provisional") &&
								state.owner === owner &&
								owner.closeClaims.size === 0 &&
								owner.consumers.size === 0
							);
						}),
					).pipe(
						Effect.flatMap((cancel) =>
							cancel ? beginCancellationFx(owner, false) : Effect.void,
						),
					),
			);

			const releaseLeaseRecordFx = Effect.fn("GameEngineCancellationFx.releaseLeaseRecordFx")(
				(record: LeaseRecord) => {
					if (record.owner === undefined) return Effect.void;
					const owner = record.owner;
					return releaseOwnerClaimFx(owner, () => {
						owner.consumers.delete(record.token);
					}).pipe(Effect.catch(() => Effect.void));
				},
			);

			const releaseCloseClaimFx = Effect.fn("GameEngineCancellationFx.releaseCloseClaimFx")(
				(owner: AcquisitionOwner, token: symbol) =>
					releaseOwnerClaimFx(owner, () => {
						owner.closeClaims.delete(token);
					}),
			);

			const settleAcquisitionFx = Effect.fn("GameEngineAcquisitionFx.settleAcquisitionFx")(
				(owner: AcquisitionOwner, exit: Exit.Exit<InstalledGameEngineResource, unknown>) =>
					withLifecycleLockFx(
						Effect.gen(function* () {
							// A cancelling owner still needs the exact validated result after joining its fiber.
							if (Exit.isSuccess(exit)) owner.resource = exit.value;
							yield* Deferred.done(owner.result, exit);
							const state = yield* Ref.get(stateRef);
							const exactOwner =
								(state._tag === "Acquiring" || state._tag === "Provisional") &&
								state.owner === owner;
							if (!exactOwner) return;
							if (Exit.isSuccess(exit)) {
								const resource = exit.value;
								yield* Ref.set(stateRef, {
									_tag: "Provisional",
									owner,
									resource,
								});
								return;
							}
							if (Cause.hasInterruptsOnly(exit.cause)) {
								yield* Ref.set(stateRef, {
									_tag: "Idle",
									lastFinalized: undefined,
								});
								return;
							}
							const failure = readExactCauseFailureFn(exit.cause);
							yield* Ref.set(
								stateRef,
								Option.isSome(failure) &&
									failure.value instanceof CriticalGameLifecycleError
									? {
											_tag: "OwnershipFailed",
											error: failure.value,
											finalization: undefined,
											cleanupExit: owner.cleanupExit,
										}
									: {
											_tag: "BootstrapFailed",
											failure: {
												packageId: owner.packageId,
												cause: exit.cause,
											},
										},
							);
						}),
					),
			);

			const validateResourceFx = Effect.fn("GameEngineAcquisitionFx.validateResourceFx")(
				(owner: AcquisitionOwner, resource: InstalledGameEngineResource) =>
					Effect.gen(function* () {
						if (resource.game.directory.packageId === owner.packageId) {
							return resource;
						}
						return yield* Effect.fail(
							new CriticalGameLifecycleError({
								operation: "engine-ownership",
								cause: new Error(
									`Game Engine creation returned package ${resource.game.directory.packageId} for requested package ${owner.packageId}.`,
								),
							}),
						);
					}),
			);

			const discardFailedResourceFx = Effect.fn(
				"GameEngineAcquisitionFx.discardFailedResourceFx",
			)(
				(
					owner: AcquisitionOwner,
					resource: InstalledGameEngineResource,
					cause: Cause.Cause<unknown>,
				) =>
					Effect.gen(function* () {
						const disposeExit = yield* Effect.exit(
							Effect.suspend(() => resource.game.disposeWithoutSaveFx),
						);
						const disposeFailure = Exit.isFailure(disposeExit)
							? readExactCauseFailureFn(disposeExit.cause)
							: Option.none();
						owner.cleanupExit = disposeExit;
						return yield* Exit.isSuccess(disposeExit)
							? Effect.failCause(cause)
							: Effect.fail(
									resource.markCriticalFailureFn(
										"engine-ownership",
										Option.isSome(disposeFailure)
											? disposeFailure.value
											: disposeExit.cause,
									),
								);
					}),
			);

			const runAcquisitionFx = Effect.fn("GameEngineAcquisitionFx.runAcquisitionFx")(
				(owner: AcquisitionOwner) =>
					Effect.uninterruptibleMask((restoreFx) =>
						Effect.gen(function* () {
							// The operation Scope owns the factory fiber. Parent cancellation must first
							// join it here so a completed resource reaches cleanup before interruption escapes.
							const creating = yield* Effect.forkIn(
								restoreFx(
									createResourceFx(owner.packageId, (exit) =>
										Effect.sync(() => {
											owner.cleanupExit = exit;
										}),
									),
								),
								operationScope,
								{
									startImmediately: true,
								},
							);
							const waitingExit = yield* Effect.exit(
								restoreFx(Fiber.await(creating)),
							);
							if (Exit.isFailure(waitingExit)) yield* Fiber.interrupt(creating);
							const creationExit = yield* Fiber.await(creating);
							if (Exit.isFailure(creationExit)) {
								return yield* Effect.failCause(
									Exit.isFailure(waitingExit) &&
										!Cause.hasInterruptsOnly(creationExit.cause)
										? Cause.combine(waitingExit.cause, creationExit.cause)
										: creationExit.cause,
								);
							}
							const resource = creationExit.value;
							if (Exit.isFailure(waitingExit)) {
								return yield* discardFailedResourceFx(
									owner,
									resource,
									waitingExit.cause,
								);
							}
							const validatedExit = yield* Effect.exit(
								restoreFx(validateResourceFx(owner, resource)),
							);
							if (Exit.isFailure(validatedExit)) {
								return yield* discardFailedResourceFx(
									owner,
									resource,
									validatedExit.cause,
								);
							}
							return validatedExit.value;
						}).pipe(Effect.onExit((exit) => settleAcquisitionFx(owner, exit))),
					),
			);

			const makeLeaseFx = Effect.fn("GameEngineAcquisitionFx.makeLeaseFx")(
				(resource: InstalledGameEngineResource, record: LeaseRecord) =>
					Effect.sync(() => {
						const lease = GameEngineLease.makeFn(resource);
						leaseRecords.set(lease, record);
						return lease;
					}),
			);

			const acquireLeaseFx: GameEngineResourceFx.Service["acquireLeaseFx"] = Effect.fn(
				"GameEngineResourceFx.acquireLeaseFx",
			)(({ packageId }) =>
				Effect.suspend(() =>
					Effect.uninterruptibleMask((restoreFx) =>
						withLifecycleLockFx(
							// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Lease admission checks lifecycle variants and package identity under one lock before it creates or joins the acquisition owner.
							Effect.gen(function* () {
								if (retired) {
									return {
										_tag: "Failure" as const,
										cause: new Error("The renderer Game owner is retired."),
									};
								}
								const state = yield* Ref.get(stateRef);
								if (state._tag === "OwnershipFailed") {
									return {
										_tag: "Failure" as const,
										cause: state.error,
									};
								}
								if (nativeClose !== undefined) {
									return {
										_tag: "Failure" as const,
										cause: new Error(
											"Native close has refused successor Game acquisition.",
										),
									};
								}
								if (state._tag === "Active") {
									return state.resource.game.directory.packageId === packageId
										? {
												_tag: "Resource" as const,
												resource: state.resource,
												record: {
													owner: undefined,
													token: Symbol(),
												} satisfies LeaseRecord,
											}
										: {
												_tag: "ReplaceActive" as const,
												resource: state.resource,
											};
								}
								if (state._tag === "Finalizing") {
									return {
										_tag: "Wait" as const,
										waitFx: Deferred.await(state.finalization.completion),
									};
								}
								// biome-ignore lint/plugin/review-if-heavy-block: Independent retirement, identity and transition guards admit wait, reuse or replacement under the same lock; nesting a variant match would obscure the shared acquisition tail.
								if (state._tag === "Cancelling") {
									return {
										_tag: "Wait" as const,
										waitFx: Deferred.await(state.cancellation.completion),
									};
								}
								if (state._tag === "RecoveringFailedSave") {
									return {
										_tag: "Wait" as const,
										waitFx: Deferred.await(state.recovery.completion),
									};
								}
								if (
									(state._tag === "Acquiring" || state._tag === "Provisional") &&
									state.owner.packageId !== packageId
								) {
									return {
										_tag: "Replace" as const,
										owner: state.owner,
									};
								}
								if (state._tag === "BootstrapFailed") {
									return {
										_tag: "CauseFailure" as const,
										cause: state.failure.cause,
									};
								}
								let owner: AcquisitionOwner;
								if (state._tag === "Acquiring" || state._tag === "Provisional") {
									owner = state.owner;
								} else {
									const result = yield* Deferred.make<
										InstalledGameEngineResource,
										unknown
									>();
									owner = {
										packageId,
										closeClaims: new Set(),
										consumers: new Set(),
										result,
										fiber: undefined,
										resource: undefined,
										cleanupExit: undefined,
									};
									yield* Ref.set(stateRef, {
										_tag: "Acquiring",
										owner,
									});
									owner.fiber = yield* Effect.forkIn(
										restoreFx(runAcquisitionFx(owner)),
										operationScope,
									);
								}
								const token = Symbol();
								owner.consumers.add(token);
								return {
									_tag: "Owner" as const,
									owner,
									token,
								};
							}),
						).pipe(
							Effect.flatMap((decision) => {
								return match(decision)
									.with(
										{
											_tag: "Failure",
										},
										(decision) => Effect.fail(decision.cause),
									)
									.with(
										{
											_tag: "CauseFailure",
										},
										(decision) => Effect.failCause(decision.cause),
									)
									.with(
										{
											_tag: "Resource",
										},
										(decision) =>
											makeLeaseFx(decision.resource, decision.record),
									)
									.with(
										{
											_tag: "Wait",
										},
										(decision) =>
											restoreFx(
												Effect.exit(decision.waitFx).pipe(
													Effect.andThen(
														acquireLeaseFx({
															packageId,
														}),
													),
												),
											),
									)
									.with(
										{
											_tag: "Replace",
										},
										(decision) =>
											restoreFx(
												beginCancellationFx(decision.owner, true).pipe(
													Effect.andThen(
														acquireLeaseFx({
															packageId,
														}),
													),
												),
											),
									)
									.with(
										{
											_tag: "ReplaceActive",
										},
										(decision) =>
											restoreFx(
												finalizeFx(
													decision.resource,
													"release",
													Effect.suspend(
														() => decision.resource.game.disposeFx,
													),
													false,
												).pipe(
													Effect.andThen(
														acquireLeaseFx({
															packageId,
														}),
													),
												),
											),
									)
									.with(
										{
											_tag: "Owner",
										},
										(decision) => {
											const record = {
												owner: decision.owner,
												token: decision.token,
											} satisfies LeaseRecord;
											// Install both cleanup paths before restoring caller interruption.
											return Effect.addFinalizer(() =>
												releaseLeaseRecordFx(record),
											).pipe(
												Effect.andThen(
													restoreFx(
														Deferred.await(decision.owner.result),
													),
												),
												Effect.flatMap((resource) =>
													makeLeaseFx(resource, record),
												),
												Effect.onInterrupt(() =>
													releaseLeaseRecordFx(record),
												),
											);
										},
									)
									.exhaustive();
							}),
						),
					),
				),
			);

			const adoptLeaseFx: GameEngineResourceFx.Service["adoptLeaseFx"] = Effect.fn(
				"GameEngineResourceFx.adoptLeaseFx",
			)((lease) =>
				withLifecycleLockFx(
					Effect.gen(function* () {
						if (retired)
							return yield* Effect.fail(
								new Error("The renderer Game owner is retired."),
							);
						const record = leaseRecords.get(lease);
						if (record === undefined) {
							return yield* Effect.fail(new Error("Unknown Game Engine lease."));
						}
						const state = yield* Ref.get(stateRef);
						if (state._tag === "OwnershipFailed") {
							return yield* Effect.fail(state.error);
						}
						if (state._tag === "Active" && state.resource === lease.resource) {
							return state.resource;
						}
						if (
							// biome-ignore lint/plugin/review-long-condition: Adoption requires the exact provisional owner, resource, and live consumer token together.
							record.owner !== undefined &&
							state._tag === "Provisional" &&
							state.owner === record.owner &&
							state.resource === lease.resource &&
							record.owner.consumers.has(record.token)
						) {
							yield* Ref.set(stateRef, {
								_tag: "Active",
								resource: state.resource,
							});
							return state.resource;
						}
						return yield* Effect.fail(
							new Error("Game Engine lease cannot adopt a stale resource."),
						);
					}),
				),
			);

			const discardFailedFx: GameEngineResourceFx.Service["discardFailedFx"] = Effect.fn(
				"GameEngineResourceFx.discardFailedFx",
			)((packageId) =>
				withLifecycleLockFx(
					Effect.gen(function* () {
						const state = yield* Ref.get(stateRef);
						if (state._tag === "OwnershipFailed") {
							return yield* Effect.fail(state.error);
						}
						if (
							state._tag !== "BootstrapFailed" ||
							state.failure.packageId !== packageId
						) {
							return yield* Effect.fail(
								new Error(
									"Failed Game exit requires one exact failed bootstrap resource.",
								),
							);
						}
						const failure = readExactCauseFailureFn(state.failure.cause);
						if (
							Option.isSome(failure) &&
							failure.value instanceof GameSaveBootstrapError
						) {
							return yield* Effect.fail(
								new Error(
									"Verified save failures require exact save cleanup before exit.",
								),
							);
						}
						yield* Ref.set(stateRef, {
							_tag: "Idle",
							lastFinalized: undefined,
						});
					}),
				),
			);

			const completeFailedSaveRecoveryFx = Effect.fn(
				"FailedSaveRecoveryFx.completeFailedSaveRecoveryFx",
			)((recovery: FailedSaveRecovery, exit: Exit.Exit<void, unknown>) =>
				withLifecycleLockFx(
					Effect.gen(function* () {
						const state = yield* Ref.get(stateRef);
						if (state._tag === "RecoveringFailedSave" && state.recovery === recovery) {
							yield* Ref.set(
								stateRef,
								Exit.isSuccess(exit)
									? {
											_tag: "Idle",
											lastFinalized: undefined,
										}
									: {
											_tag: "BootstrapFailed",
											failure: recovery.failure,
										},
							);
						}
						yield* Deferred.done(recovery.completion, exit);
					}),
				),
			);

			const runFailedSaveRecoveryFx = Effect.fn(
				"FailedSaveRecoveryFx.runFailedSaveRecoveryFx",
			)((recovery: FailedSaveRecovery) =>
				clearSaveFx(recovery.error.saveKey).pipe(
					Effect.exit,
					Effect.flatMap((exit) => completeFailedSaveRecoveryFx(recovery, exit)),
				),
			);

			const recoverFailedSaveFx: GameEngineResourceFx.Service["recoverFailedSaveFx"] =
				Effect.fn("GameEngineResourceFx.recoverFailedSaveFx")(({ packageId }) =>
					Effect.uninterruptibleMask((restoreFx) =>
						withLifecycleLockFx(
							Effect.gen(function* () {
								if (retired) {
									return {
										_tag: "Failure" as const,
										cause: new Error("The renderer Game owner is retired."),
									};
								}
								const state = yield* Ref.get(stateRef);
								if (state._tag === "OwnershipFailed") {
									return {
										_tag: "Failure",
										cause: state.error,
									} as const;
								}
								if (state._tag === "RecoveringFailedSave") {
									return state.recovery.failure.packageId === packageId
										? ({
												_tag: "Wait",
												completion: state.recovery.completion,
											} as const)
										: ({
												_tag: "Failure",
												cause: new Error(
													"Game save recovery package identity does not match its failed resource.",
												),
											} as const);
								}
								if (state._tag !== "BootstrapFailed") {
									return {
										_tag: "Failure",
										cause: new Error(
											"Game save recovery requires an exact verified bootstrap save failure.",
										),
									} as const;
								}
								const failure = readExactCauseFailureFn(state.failure.cause);
								if (
									Option.isNone(failure) ||
									!(failure.value instanceof GameSaveBootstrapError)
								) {
									return {
										_tag: "Failure",
										cause: new Error(
											"Game save recovery requires an exact verified bootstrap save failure.",
										),
									} as const;
								}
								// biome-ignore lint/plugin/review-if-heavy-block: Retirement, state, failure kind and exact package identity are sequential admission checks, not interchangeable decision variants.
								if (
									state.failure.packageId !== packageId ||
									failure.value.saveKey.packageId !== packageId
								) {
									return {
										_tag: "Failure",
										cause: new Error(
											"Game save recovery package identity does not match its failed resource.",
										),
									} as const;
								}
								const completion = yield* Deferred.make<void, unknown>();
								const recovery = {
									failure: state.failure,
									error: failure.value,
									completion,
								} satisfies FailedSaveRecovery;
								yield* Ref.set(stateRef, {
									_tag: "RecoveringFailedSave",
									recovery,
								});
								yield* Effect.forkIn(
									restoreFx(runFailedSaveRecoveryFx(recovery)),
									operationScope,
								);
								return {
									_tag: "Lead",
									completion,
								} as const;
							}),
						),
					).pipe(
						Effect.flatMap((decision) => {
							return match(decision)
								.with(
									{
										_tag: "Failure",
									},
									(decision) => Effect.fail(decision.cause),
								)
								.with(
									{
										_tag: "Lead",
									},
									{
										_tag: "Wait",
									},
									(decision) => Deferred.await(decision.completion),
								)
								.exhaustive();
						}),
					),
				);

			// Both native admission and provisional retention are decided under the same lifecycle permit.
			const decideCloseClaimFx = Effect.gen(function* () {
				if (retired)
					return {
						_tag: "None",
					} as const;
				if (nativeClose?.resource !== undefined) {
					return nativeClose.resource === null
						? ({
								_tag: "None",
							} as const)
						: ({
								_tag: "Resource",
								resource: nativeClose.resource,
							} as const);
				}
				const state = yield* Ref.get(stateRef);
				return yield* match(state)
					.returnType<Effect.Effect<ClaimDecision, CriticalGameLifecycleError>>()
					.with(
						{
							_tag: "Idle",
						},
						{
							_tag: "BootstrapFailed",
						},
						{
							_tag: "RecoveringFailedSave",
						},
						() =>
							Effect.succeed({
								_tag: "None",
							}),
					)
					.with(
						{
							_tag: "OwnershipFailed",
						},
						(state) =>
							state.finalization === undefined
								? Effect.fail(state.error)
								: Effect.succeed({
										_tag: "Resource",
										resource: state.finalization.resource,
									}),
					)
					.with(
						{
							_tag: "Active",
						},
						(state) =>
							Effect.succeed({
								_tag: "Resource",
								resource: state.resource,
							}),
					)
					.with(
						{
							_tag: "Finalizing",
						},
						(state) =>
							Effect.succeed({
								_tag: "Resource",
								resource: state.finalization.resource,
							}),
					)
					.with(
						{
							_tag: "Cancelling",
						},
						(state) =>
							Effect.succeed({
								_tag: "WaitCancellation",
								completion: state.cancellation.completion,
							}),
					)
					.with(
						{
							_tag: "Acquiring",
						},
						{
							_tag: "Provisional",
						},
						(state) =>
							Effect.sync(() => {
								const token = Symbol();
								state.owner.closeClaims.add(token);
								return {
									_tag: "Owner",
									owner: state.owner,
									token,
								};
							}),
					)
					.exhaustive();
			});

			const settleCloseClaimFx = (
				decision: ClaimDecision,
			): GameEngineResourceFx.Service["claimForCloseFx"] =>
				match(decision)
					.with(
						{
							_tag: "None",
						},
						() => Effect.succeed(null),
					)
					.with(
						{
							_tag: "Resource",
						},
						(decision) => Effect.succeed(decision.resource),
					)
					.with(
						{
							_tag: "WaitCancellation",
						},
						(decision) =>
							Effect.exit(Deferred.await(decision.completion)).pipe(
								Effect.andThen(claimForCloseFx),
							),
					)
					.with(
						{
							_tag: "Owner",
						},
						(decision) =>
							Deferred.await(decision.owner.result).pipe(
								Effect.flatMap((resource) =>
									withLifecycleLockFx(
										Effect.gen(function* () {
											if (retired) return null;
											const state = yield* Ref.get(stateRef);
											if (
												state._tag === "Provisional" &&
												state.owner === decision.owner &&
												state.resource === resource
											) {
												yield* Ref.set(stateRef, {
													_tag: "Active",
													resource,
												});
												return resource;
											}
											if (
												state._tag === "Active" &&
												state.resource === resource
											) {
												return resource;
											}
											if (state._tag === "OwnershipFailed") {
												return yield* Effect.fail(state.error);
											}
											return null;
										}),
									),
								),
								Effect.onInterrupt(() =>
									releaseCloseClaimFx(decision.owner, decision.token),
								),
								Effect.catchCause((cause) => {
									const failure = readExactCauseFailureFn(cause);
									return Option.isSome(failure) &&
										failure.value instanceof CriticalGameLifecycleError
										? Effect.fail(failure.value)
										: Effect.succeed(null);
								}),
							),
					)
					.exhaustive();

			const claimForCloseFx: GameEngineResourceFx.Service["claimForCloseFx"] =
				withLifecycleLockFx(decideCloseClaimFx).pipe(Effect.flatMap(settleCloseClaimFx));

			const claimNativeCloseFx = Effect.acquireRelease(
				withLifecycleLockFx(
					Effect.gen(function* () {
						if (nativeClose !== undefined)
							return yield* Effect.fail(
								new Error("Native close is already admitted."),
							);
						const decision = yield* decideCloseClaimFx;
						const admission: NativeCloseAdmission = {
							resource: undefined,
						};
						nativeClose = admission;
						return {
							admission,
							decision,
						};
					}),
				),
				({ admission }) =>
					withLifecycleLockFx(
						Effect.sync(() => {
							if (nativeClose === admission) nativeClose = undefined;
						}),
					),
			).pipe(
				Effect.flatMap(({ admission, decision }) =>
					settleCloseClaimFx(decision).pipe(
						Effect.tap((resource) =>
							withLifecycleLockFx(
								Effect.sync(() => {
									admission.resource = resource;
								}),
							),
						),
					),
				),
			);

			const settleShutdownOperationFx = Effect.fn(
				"GameEngineResourceFx.settleShutdownOperationFx",
			)(
				(exit: Exit.Exit<void, unknown>): Effect.Effect<void, unknown> =>
					Effect.gen(function* () {
						const state = yield* withLifecycleLockFx(Ref.get(stateRef));
						const cleanupExit =
							state._tag === "OwnershipFailed" ? state.cleanupExit : undefined;
						const remainingFx =
							retired && cleanupExit === undefined ? shutdownFx() : Effect.void;
						if (Exit.isSuccess(exit)) return yield* remainingFx;
						const operationExit =
							state._tag === "OwnershipFailed"
								? (cleanupExit ?? state.finalization?.exit ?? exit)
								: exit;
						if (Exit.isSuccess(operationExit)) return yield* remainingFx;
						const cause = operationExit.cause;
						// Final-save rejection remains frozen and observable through the owner; cleanup defects must also reach Scope disposal.
						return yield* cleanupExit !== undefined || Cause.hasDies(cause)
							? remainingFx.pipe(
									Effect.exit,
									Effect.flatMap((remainingExit) =>
										Effect.failCause(
											Exit.isFailure(remainingExit)
												? Cause.combine(cause, remainingExit.cause)
												: cause,
										),
									),
								)
							: remainingFx;
					}),
			);

			const shutdownFx = Effect.fn("GameEngineResourceFx.shutdownFx")(
				(): Effect.Effect<void, unknown> =>
					Effect.suspend(() =>
						withLifecycleLockFx(
							Effect.gen(function* () {
								const state = yield* Ref.get(stateRef);
								return match(state)
									.with(
										{
											_tag: "Acquiring",
										},
										{
											_tag: "Provisional",
										},
										(state) => ({
											_tag: "Cancel" as const,
											owner: state.owner,
										}),
									)
									.with(
										{
											_tag: "Cancelling",
										},
										(state) => ({
											_tag: "Wait" as const,
											waitFx: Deferred.await(state.cancellation.completion),
										}),
									)
									.with(
										{
											_tag: "Active",
										},
										(state) => ({
											_tag: retired
												? ("Discard" as const)
												: ("Release" as const),
											resource: state.resource,
										}),
									)
									.with(
										{
											_tag: "Finalizing",
										},
										(state) => ({
											_tag: "Wait" as const,
											waitFx: Deferred.await(state.finalization.completion),
										}),
									)
									.with(
										{
											_tag: "RecoveringFailedSave",
										},
										(state) => ({
											_tag: "Wait" as const,
											waitFx: Deferred.await(state.recovery.completion),
										}),
									)
									.with(
										{
											_tag: "Idle",
										},
										{
											_tag: "BootstrapFailed",
										},
										() => ({
											_tag: "Done" as const,
										}),
									)
									.with(
										{
											_tag: "OwnershipFailed",
										},
										(state) => {
											if (
												state.cleanupExit !== undefined &&
												Exit.isFailure(state.cleanupExit)
											) {
												return {
													_tag: "CleanupFailure" as const,
													cause: state.cleanupExit.cause,
												};
											}
											if (retired && state.finalization !== undefined) {
												return {
													_tag: "Discard" as const,
													resource: state.finalization.resource,
												};
											}
											return {
												_tag: "Done" as const,
											};
										},
									)
									.exhaustive();
							}),
						).pipe(
							Effect.flatMap((decision) => {
								return match(decision)
									.with(
										{
											_tag: "Cancel",
										},
										(decision) =>
											beginCancellationFx(decision.owner, true).pipe(
												Effect.exit,
												Effect.flatMap(settleShutdownOperationFx),
											),
									)
									.with(
										{
											_tag: "Wait",
										},
										(decision) =>
											Effect.exit(decision.waitFx).pipe(
												Effect.flatMap(settleShutdownOperationFx),
											),
									)
									.with(
										{
											_tag: "Release",
										},
										(decision) =>
											finalizeFx(
												decision.resource,
												"release",
												disposeForReleaseFx(decision.resource),
												true,
											).pipe(
												Effect.exit,
												Effect.flatMap(settleShutdownOperationFx),
											),
									)
									.with(
										{
											_tag: "Discard",
										},
										(decision) =>
											// A failed final save leaves a frozen child runtime alive; takeover must release it too.
											Effect.exit(
												Effect.suspend(
													() =>
														decision.resource.game.disposeWithoutSaveFx,
												),
											).pipe(
												Effect.flatMap((exit) =>
													withLifecycleLockFx(
														Effect.gen(function* () {
															if (Exit.isSuccess(exit)) {
																yield* Ref.set(stateRef, {
																	_tag: "Idle",
																	lastFinalized:
																		decision.resource,
																});
																return;
															}
															const state = yield* Ref.get(stateRef);
															yield* Ref.set(stateRef, {
																_tag: "OwnershipFailed",
																error: decision.resource.markCriticalFailureFn(
																	"engine-ownership",
																	exit.cause,
																),
																finalization:
																	state._tag === "OwnershipFailed"
																		? state.finalization
																		: undefined,
															});
															return yield* Effect.failCause(
																exit.cause,
															);
														}),
													),
												),
											),
									)
									.with(
										{
											_tag: "CleanupFailure",
										},
										(decision) => Effect.failCause(decision.cause),
									)
									.with(
										{
											_tag: "Done",
										},
										() => Effect.void,
									)
									.exhaustive();
							}),
						),
					),
			);

			const failedBootstrapFx: GameEngineResourceFx.Service["failedBootstrapFx"] =
				// This synchronous snapshot borrows the canonical receipt; only locked transitions replace it.
				Ref.get(stateRef).pipe(
					Effect.map((state) =>
						state._tag === "BootstrapFailed" ? state.failure : null,
					),
				);

			const readCurrentFx = Effect.fn("GameEngineResourceFx.currentFx")(() =>
				Effect.suspend(() =>
					withLifecycleLockFx(
						Effect.gen(function* () {
							const state = yield* Ref.get(stateRef);
							return yield* match(state)
								.with(
									{
										_tag: "OwnershipFailed",
									},
									({ error }) => Effect.fail(error),
								)
								.with(
									{
										_tag: "Active",
									},
									({ resource }) => Effect.succeed(resource),
								)
								.with(
									{
										_tag: "Finalizing",
									},
									({ finalization }) => Effect.succeed(finalization.resource),
								)
								.otherwise(() => Effect.succeed(null));
						}),
					),
				),
			);

			const admitCurrentFx = Effect.fn("GameEngineResourceFx.admitCurrentFx")(
				(): GameEngineResourceFx.Service["admitCurrentFx"] =>
					withLifecycleLockFx(
						Effect.gen(function* () {
							const state = yield* Ref.get(stateRef);
							return match(state)
								.with(
									{
										_tag: "OwnershipFailed",
									},
									({ error }) => Effect.fail(error),
								)
								.with(
									{
										_tag: "Finalizing",
									},
									({ finalization }) =>
										// Only the waiter is interruptible; the accepted operation retains settlement.
										Deferred.await(finalization.completion).pipe(
											Effect.andThen(admitCurrentFx()),
										),
								)
								.with(
									{
										_tag: "Active",
									},
									({ resource }) => {
										const failure = resource.getCriticalFailureFn();
										return failure === null
											? Effect.succeed(resource)
											: Effect.fail(failure);
									},
								)
								.otherwise(() => Effect.succeed(null));
						}),
					).pipe(Effect.flatten),
			);

			const prepareStudioHandoffFx: GameEngineResourceFx.Service["prepareStudioHandoffFx"] =
				Effect.fn("GameEngineResourceFx.prepareStudioHandoffFx")(() =>
					Effect.suspend(() => {
						const retryAfterFx = (operationFx: Effect.Effect<void, unknown, never>) =>
							Effect.exit(operationFx).pipe(Effect.andThen(prepareStudioHandoffFx));
						return withLifecycleLockFx(
							Ref.get(stateRef).pipe(
								Effect.map(
									(
										state,
									): GameEngineResourceFx.Service["prepareStudioHandoffFx"] => {
										return match(state)
											.with(
												{
													_tag: "Idle",
												},
												{
													_tag: "BootstrapFailed",
												},
												() => Effect.succeed(null),
											)
											.with(
												{
													_tag: "OwnershipFailed",
												},
												(state) => Effect.fail(state.error),
											)
											.with(
												{
													_tag: "Active",
												},
												(state) => Effect.succeed(state.resource),
											)
											.with(
												{
													_tag: "Acquiring",
												},
												{
													_tag: "Provisional",
												},
												(state) =>
													beginCancellationFx(state.owner, true).pipe(
														Effect.andThen(prepareStudioHandoffFx),
													),
											)
											.with(
												{
													_tag: "Cancelling",
												},
												(state) =>
													retryAfterFx(
														Deferred.await(
															state.cancellation.completion,
														),
													),
											)
											.with(
												{
													_tag: "Finalizing",
												},
												(state) =>
													retryAfterFx(
														Deferred.await(
															state.finalization.completion,
														),
													),
											)
											.with(
												{
													_tag: "RecoveringFailedSave",
												},
												(state) =>
													retryAfterFx(
														Deferred.await(state.recovery.completion),
													),
											)
											.exhaustive();
									},
								),
							),
						).pipe(Effect.flatten);
					}),
				)();

			const closeFx: GameEngineResourceFx.Service["closeFx"] = Effect.fn(
				"GameEngineResourceFx.closeFx",
			)((resource) =>
				Effect.exit(
					finalizeFx(resource, "release", disposeForReleaseFx(resource), true, true),
				).pipe(
					Effect.flatMap(
						(exit): Effect.Effect<GameEngineResourceFx.CloseResult, never, never> => {
							if (Exit.isSuccess(exit)) {
								return Effect.succeed({
									type: "saved",
								});
							}
							const failure = readExactCauseFailureFn(exit.cause);
							return Effect.succeed({
								type: "finalization-failed" as const,
								cause: Option.isSome(failure) ? failure.value : exit.cause,
							});
						},
					),
				),
			);

			const service = {
				retireFx: Effect.sync(() => {
					// Mark permanent retirement before React unmount, even while a lifecycle transition holds the lock.
					retired = true;
				}).pipe(
					Effect.andThen(
						withLifecycleLockFx(
							Effect.gen(function* () {
								if (retirementFiber === undefined) {
									// Explicit retirement and later Scope disposal join one admitted discard attempt.
									retirementFiber = yield* Effect.forkIn(
										shutdownFx(),
										operationScope,
									);
								}
								return retirementFiber;
							}),
						),
					),
					Effect.flatMap(Fiber.join),
					Effect.uninterruptible,
				),
				failedBootstrapFx,
				currentFx: readCurrentFx(),
				admitCurrentFx: admitCurrentFx(),
				prepareStudioHandoffFx,
				acquireLeaseFx,
				adoptLeaseFx,
				claimForCloseFx,
				claimNativeCloseFx,
				releaseFx,
				restoreFx,
				resetFx,
				closeFx,
				discardFailedFx,
				recoverFailedSaveFx,
			} satisfies GameEngineResourceFx.Service;

			yield* Effect.addFinalizer(() =>
				Effect.suspend(() => (retired ? service.retireFx : shutdownFx())).pipe(
					Effect.catchCause((cause) => {
						const error = Cause.findError(cause);
						if (Result.isFailure(error)) return Effect.failCause(error.failure);
						const failure = readExactCauseFailureFn(cause);
						// Scope cleanup promotes typed rejection without dropping a mixed Cause's sibling defects.
						return Effect.die(Option.isSome(failure) ? failure.value : cause);
					}),
					Effect.ensuring(Scope.close(operationScope, Exit.void)),
				),
			);
			return service;
		}),
);
