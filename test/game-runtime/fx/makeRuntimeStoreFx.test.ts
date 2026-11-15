import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Deferred, Effect, Fiber, Option, Stream } from "effect";
import { describe, expect, it } from "@effect/vitest";

import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

const RuntimeStoreTestLayer = GameRuntimeLayerFx({
	config: prepareGameConfigFn(createJobTestConfig()),
});

const advanceTransitionFx = Effect.fn("advanceTransitionFx")(function* (
	transition: CommittedTransitionSchema.Type,
) {
	return {
		sequence: transition.sequence + 1,
		previousRuntime: transition.runtime,
		random: transition.random,
		runtime: {
			...transition.runtime,
		},
		events: [],
	} satisfies CommittedTransitionSchema.Type;
});

describe("makeRuntimeStoreFx", () => {
	it.effect(
		"returns a no-op result without changing or publishing the identical transition",
		() =>
			Effect.gen(function* () {
				const store = yield* RuntimeStoreFx;
				const before = yield* store.read;
				const replaySeen = yield* Deferred.make<void>();
				const publishedFiber = yield* store.changes.pipe(
					Stream.tap(() => Deferred.succeed(replaySeen, undefined)),
					Stream.drop(1),
					Stream.runHead,
					Effect.forkChild,
				);
				yield* Deferred.await(replaySeen);

				const commandResult = yield* store.modifyEffectFx((transition) =>
					Effect.succeed([
						"unchanged",
						transition,
					] as const),
				);
				const afterNoOp = yield* store.read;
				const marker = yield* advanceTransitionFx(afterNoOp);
				yield* store.modifyEffectFx(() =>
					Effect.succeed([
						undefined,
						marker,
					] as const),
				);
				const publication = Option.getOrThrow(yield* Fiber.join(publishedFiber));

				expect(commandResult).toBe("unchanged");
				expect(afterNoOp).toBe(before);
				expect(publication).toBe(marker);
			}).pipe(Effect.provide(RuntimeStoreTestLayer)),
	);

	it.effect(
		"serializes competing effectful planners against the latest committed transition",
		() =>
			Effect.gen(function* () {
				const store = yield* RuntimeStoreFx;
				const firstEntered = yield* Deferred.make<void>();
				const releaseFirst = yield* Deferred.make<void>();
				const secondEntered = yield* Deferred.make<void>();

				const firstFiber = yield* store
					.modifyEffectFx((transition) =>
						Deferred.succeed(firstEntered, undefined).pipe(
							Effect.andThen(Deferred.await(releaseFirst)),
							Effect.andThen(
								advanceTransitionFx(transition).pipe(
									Effect.map(
										(nextTransition) =>
											[
												transition,
												nextTransition,
											] as const,
									),
								),
							),
						),
					)
					.pipe(Effect.forkChild);
				yield* Deferred.await(firstEntered);

				const secondFiber = yield* store
					.modifyEffectFx((transition) =>
						Deferred.succeed(secondEntered, undefined).pipe(
							Effect.andThen(
								advanceTransitionFx(transition).pipe(
									Effect.map(
										(nextTransition) =>
											[
												transition,
												nextTransition,
											] as const,
									),
								),
							),
						),
					)
					.pipe(Effect.forkChild);
				const secondBeforeRelease = yield* Deferred.poll(secondEntered);

				yield* Deferred.succeed(releaseFirst, undefined);
				const firstInput = yield* Fiber.join(firstFiber);
				const secondInput = yield* Fiber.join(secondFiber);

				const after = yield* store.read;

				expect(Option.isNone(secondBeforeRelease)).toBe(true);
				expect(secondInput.sequence).toBe(firstInput.sequence + 1);
				expect(secondInput.previousRuntime).toBe(firstInput.runtime);
				expect(after.sequence).toBe(secondInput.sequence + 1);
			}).pipe(Effect.provide(RuntimeStoreTestLayer)),
	);
});
