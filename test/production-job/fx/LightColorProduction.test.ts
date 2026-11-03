import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { startFx } from "~/game-start/fx/startFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { readTileLightingFx } from "~/lighting/fx/readTileLightingFx";
import { compareLightColorFn } from "~/lighting/fn/compareLightColorFn";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { transitionAtmosphereFx } from "~/atmosphere/fx/transitionAtmosphereFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";

import { config } from "./LightColorProduction.test/fixture";

const moveBlueFx = Effect.fnUntraced(function* (x: number) {
	const runtime = yield* readRuntimeFx();
	const blue = runtime.items.find(({ item }) => item.uid === "blue");
	if (blue === undefined || blue.location.scope !== "board") throw new Error("Missing source");
	return yield* dropItemFx({
		kind: "exact",
		source: {
			itemId: blue.id,
			revision: blue.revision,
			location: blue.location,
		},
		target: {
			kind: "slot",
			occupant: null,
			location: {
				...blue.location,
				position: {
					x,
					y: 0,
				},
			},
		},
	});
});

// A color-gated paid Job must pause/resume on unseen-space light changes and survive save hydration without charging twice.
it("uses the combined ungraded light for paid Production continuation and save/reload in an unseen Space", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const initial = yield* readRuntimeFx();
			const owner = initial.items.find(({ item }) => item.uid === "owner");
			if (owner === undefined || owner.location.scope !== "board")
				throw new Error("Missing owner");
			const origin = owner.location;
			expect(initial.currentSpace).not.toBe(origin.space);
			const facts = yield* readTileLightingFx(origin);
			expect(facts.contributions).toHaveLength(2);
			expect(facts.total.red).toBeGreaterThan(facts.ambient.red);
			expect(facts.total.blue).toBeGreaterThan(1);
			expect(
				compareLightColorFn({
					total: facts.total,
					color: "#0000FF",
					tolerance: 0.02,
				}).accepted,
			).toBe(true);
			const work = {
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
			};
			yield* moveBlueFx(4);
			expect(Result.isFailure(yield* startLineFx(work).pipe(Effect.result))).toBe(true);
			expect(
				(yield* readRuntimeFx()).items.find(({ id }) => id === owner.id)?.counters?.energy
					?.value,
			).toBe(2);
			yield* moveBlueFx(0);
			yield* startLineFx(work);
			let runtime = yield* readRuntimeFx();
			expect(runtime.items.find(({ id }) => id === owner.id)?.counters?.energy?.value).toBe(
				1,
			);
			expect(runtime.jobs).toHaveLength(1);
			yield* transitionAtmosphereFx({
				space: origin.space,
				atmosphereUid: "strong-red",
				duration: 0,
				sweep: {
					angle: null,
					softness: 0.3,
					irregularity: 0,
				},
			});
			const red = yield* readTileLightingFx(origin);
			expect(
				compareLightColorFn({
					total: red.total,
					color: "#0000FF",
					tolerance: 0.02,
				}).accepted,
			).toBe(false);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 500,
			});
			runtime = yield* readRuntimeFx();
			expect(runtime.jobs[0]?.remainingMs).toBe(300);
			const restored = yield* fromStateFx({
				state: JSON.parse(
					JSON.stringify(
						fromRuntimeFn({
							runtime,
						}),
					),
				),
			});
			yield* modifyRuntimeFx(() =>
				Effect.succeed([
					undefined,
					restored,
				] as const),
			);
			expect((yield* readTileLightingFx(origin)).total).toEqual(red.total);
			yield* transitionAtmosphereFx({
				space: origin.space,
				atmosphereUid: "dim-red",
				duration: 0,
				sweep: {
					angle: null,
					softness: 0.3,
					irregularity: 0,
				},
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 3 * BackgroundSimulationWindowMs,
			});
			runtime = yield* readRuntimeFx();
			expect(runtime.jobs).toHaveLength(0);
			expect(runtime.items.find(({ id }) => id === owner.id)?.counters?.energy?.value).toBe(
				2,
			);
			// Removing the sources leaves red ambient; a rejected start cannot spend the Counter.
			yield* modifyRuntimeFx((current) =>
				Effect.succeed([
					undefined,
					{
						...current,
						items: current.items.filter(({ id }) => id === owner.id),
					},
				] as const),
			);
			expect(Result.isFailure(yield* startLineFx(work).pipe(Effect.result))).toBe(true);
			expect((yield* readRuntimeFx()).items[0]?.counters?.energy?.value).toBe(2);
			expect((yield* readRuntimeFx()).currentSpace).toBe(
				readSpaceInstanceIdFn({
					spaceUid: "viewed",
				}),
			);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
