import { Effect, Exit, PubSub, SubscriptionRef } from "effect";

import type { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { RuntimeStoreObservationFx } from "~/game-runtime/context/RuntimeStoreObservationFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

/** Builds the one authoritative, replaying committed-transition reference. */
export const makeRuntimeStoreFx = Effect.fn("makeRuntimeStoreFx")(function* (
	initial: CommittedTransitionSchema.Type,
) {
	const ref = yield* SubscriptionRef.make(initial);
	const observation = yield* RuntimeStoreObservationFx;
	const modifyEffectFx: RuntimeStoreFx.Service["modifyEffectFx"] = (updateFx, onCommitFn) => {
		const commitFx = Effect.suspend(() => {
			if (onCommitFn?.() === false) return Effect.interrupt;
			const transition = SubscriptionRef.getUnsafe(ref);
			if (observation !== undefined)
				return Effect.gen(function* () {
					const attempt = yield* observation.beginFx(transition).pipe(
						Effect.catchCause(() =>
							Effect.succeed({
								kind: "inactive",
							} as const),
						),
					);
					const update = Effect.suspend(() => updateFx(transition));
					return yield* (
						attempt.kind === "active"
							? update.pipe(
									Effect.provideService(RuntimeIdentityFx, attempt.identityFx),
								)
							: update
					).pipe(
						Effect.map(([result, nextTransition]) => {
							if (nextTransition !== transition) {
								ref.value = nextTransition;
								PubSub.publishUnsafe(ref.pubsub, nextTransition);
							}
							// No asynchronous boundary may separate assignment and comparison.
							try {
								if (attempt.kind === "active")
									attempt.committedFn(nextTransition, result);
							} catch {
								// Experimental observers cannot revoke an assigned primary commit.
							}
							return result;
						}),
						Effect.onExit((exit) =>
							Effect.sync(() => {
								try {
									if (attempt.kind === "active" && Exit.isFailure(exit))
										attempt.failedFn(exit.cause);
								} catch {
									// Preserve the primary's exact failure or interruption Cause.
								}
							}),
						),
					);
				});
			return updateFx(transition).pipe(
				Effect.map(([result, nextTransition]) => {
					if (nextTransition !== transition) {
						ref.value = nextTransition;
						PubSub.publishUnsafe(ref.pubsub, nextTransition);
					}
					return result;
				}),
			);
		});
		// The same reference owns the lock. Waiting remains cancellable; admitted protection includes assignment.
		return ref.semaphore.withPermit(
			onCommitFn === undefined ? commitFx : Effect.uninterruptible(commitFx),
		);
	};

	return {
		ref,
		read: SubscriptionRef.get(ref),
		readUnsafeFn: () => SubscriptionRef.getUnsafe(ref),
		changes: SubscriptionRef.changes(ref),
		modifyEffectFx,
	} satisfies RuntimeStoreFx.Service;
});
