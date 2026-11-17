import { Context, Effect, PubSub, Random, SubscriptionRef } from "effect";

import type { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { GameRandomFx } from "~/game-random/context/GameRandomFx";
import { makeGameRandomFx } from "~/game-random/fx/makeGameRandomFx";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";

/** Builds the one authoritative, replaying committed-transition reference. */
export const makeRuntimeStoreFx = Effect.fn("makeRuntimeStoreFx")(function* (
	initial: CommittedTransitionSchema.Type,
) {
	const ref = yield* SubscriptionRef.make(initial);
	const allocator = yield* RuntimeIdAllocatorFx;
	const modifyEffectFx: RuntimeStoreFx.Service["modifyEffectFx"] = (updateFx, onCommitFn) => {
		const commitFx = Effect.gen(function* () {
			if (onCommitFn?.() === false) return yield* Effect.interrupt;
			const transition = SubscriptionRef.getUnsafe(ref);
			const random = yield* makeGameRandomFx(transition.random);
			const services = Context.make(GameRandomFx, random).pipe(
				Context.add(RuntimeIdAllocatorFx, allocator),
				Context.add(Random.Random, random.random),
			);
			return yield* updateFx(transition).pipe(
				Effect.provide(services),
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
		read: SubscriptionRef.get(ref),
		readCheckpoint: ref.semaphore.withPermit(
			Effect.gen(function* () {
				const transition = SubscriptionRef.getUnsafe(ref);
				return {
					sequence: transition.sequence,
					identityCursor: yield* allocator.readCursor,
					random: transition.random,
					state: fromRuntimeFn({
						runtime: transition.runtime,
					}),
				};
			}),
		),
		readUnsafeFn: () => SubscriptionRef.getUnsafe(ref),
		changes: SubscriptionRef.changes(ref),
		modifyEffectFx,
	} satisfies RuntimeStoreFx.Service;
});
