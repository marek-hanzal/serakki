import { Effect, PubSub, SubscriptionRef } from "effect";

import type { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";

/** Builds the one authoritative, replaying committed-transition reference. */
export const makeRuntimeStoreFx = Effect.fn("makeRuntimeStoreFx")(function* (
	initial: CommittedTransitionSchema.Type,
) {
	const ref = yield* SubscriptionRef.make(initial);
	const modifyEffectFx: RuntimeStoreFx.Service["modifyEffectFx"] = (updateFx, onCommitFn) => {
		const commitFx = Effect.suspend(() => {
			if (onCommitFn?.() === false) return Effect.interrupt;
			const transition = SubscriptionRef.getUnsafe(ref);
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
