import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Deferred, Effect, Fiber, Random } from "effect";
import { expect, it } from "vitest";
import { createMoveConfig, setupFx, applyFx, moves } from "./MoveOutcome.allowance.test/fixture";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { OutcomeRuntimeFx } from "~/outcome/context/OutcomeRuntimeFx";

it("caps sibling Production Moves in one plan, finishes non-Move outcomes and admits later work with a fresh budget", async () => {
	const config = createMoveConfig();
	const result = await Effect.runPromise(
		Effect.gen(function* () {
			yield* setupFx;
			const store = yield* CommittedTransitionsFx;
			yield* startLineFx({
				ownerItemId: "moving",
				productionUid: "wander",
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const first = yield* store.read;
			yield* assertRuntimeFx({
				runtime: first.runtime,
			});
			yield* startLineFx({
				ownerItemId: "moving",
				productionUid: "wander",
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			const second = yield* store.read;
			yield* assertRuntimeFx({
				runtime: second.runtime,
			});
			return {
				first,
				second,
			};
		}).pipe(
			useGameFx({
				config,
			}),
			Random.withSeed("bounded-moves"),
			Effect.timeout(5000),
		),
	);
	// The contract is a total allowance, not a wall-time timeout or a live-item cap.
	expect(result.first.events.filter((event) => event.type === "item:interacted")).toHaveLength(
		128,
	);
	expect(result.first.runtime.items).toHaveLength(2);
	expect(result.first.runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "room-7",
		}),
	);
	expect(result.second.events.filter(({ type }) => type === "item:interacted")).toHaveLength(128);
	expect(result.second.runtime.jobs).toEqual([]);
});

it("rolls back a rejected Move plan and restores its invocation-local allowance for retry", async () => {
	const result = await Effect.runPromise(
		Effect.gen(function* () {
			yield* setupFx;
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const rejection = yield* applyFx([
				...moves,
				{
					subject: "item" as const,
					type: "item",
					itemUid: "output",
					quantity: {
						min: 2,
						max: 2,
					},
					placement: "drop",
				},
			]).pipe(Effect.result);
			expect(yield* store.read).toBe(before);
			yield* applyFx();
			return {
				rejection,
				after: yield* store.read,
			};
		}).pipe(
			useGameFx({
				config: createMoveConfig(),
			}),
			Random.withSeed("retry-moves"),
			Effect.timeout(5000),
		),
	);
	expect(result.rejection).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "PlacementUnavailableError",
		},
	});
	expect(result.after.events.filter(({ type }) => type === "item:interacted")).toHaveLength(128);
});

it("discards a cancelled draft and its partially consumed allowance without leaking either to the next command", async () => {
	const result = await Effect.runPromise(
		Effect.gen(function* () {
			yield* setupFx;
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const interaction = yield* OutcomeRuntimeFx;
			const entered = yield* Deferred.make<void>();
			const resume = yield* Deferred.make<void>();
			let attempts = 0;
			const blocked = yield* applyFx().pipe(
				Effect.provideService(OutcomeRuntimeFx, {
					...interaction,
					applyInteractionFx: (props) =>
						Effect.gen(function* () {
							attempts += 1;
							if (attempts === 3) {
								yield* Deferred.succeed(entered, undefined);
								yield* Deferred.await(resume);
							}
							return yield* interaction.applyInteractionFx(props);
						}),
				}),
				Effect.forkChild,
			);
			yield* Deferred.await(entered);
			expect(yield* store.read).toBe(before);
			yield* Fiber.interrupt(blocked);
			expect(yield* store.read).toBe(before);
			yield* applyFx();
			return yield* store.read;
		}).pipe(
			useGameFx({
				config: createMoveConfig(),
			}),
			Random.withSeed("cancel-moves"),
			Effect.timeout(5000),
		),
	);
	expect(result.events.filter(({ type }) => type === "item:interacted")).toHaveLength(128);
});
