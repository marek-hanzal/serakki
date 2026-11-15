import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	multiSpaceTestConfig,
	MultiSpaceTestUids as U,
} from "~test/space/support/multiSpaceTestConfig";

describe("multi-space simulation", () => {
	it("completes active jobs outside the presented space", () => {
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				const worker = yield* spawnItemFx({
					itemUid: U.worker,
					spaceUid: U.room2,
					position: {
						x: 0,
						y: 0,
					},
				});
				yield* startLineFx({
					ownerItemId: worker.id,
					productionUid: U.run,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 2 * SimulationStepMs,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config: multiSpaceTestConfig,
				}),
			),
		);
		const home = readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.home,
		});
		const remote = readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.room2,
		});
		expect(home).toBeDefined();
		expect(remote).toBeDefined();
		expect(runtime.currentSpace).toBe(home);
		expect(runtime.jobs).toEqual([]);
		expect(
			runtime.items.some((item) => item.item.uid === U.log && item.location.space === remote),
		).toBe(true);
		expect(
			runtime.items.some((item) => item.item.uid === U.log && item.location.space === home),
		).toBe(false);
	});

	it("ages timers and applies explicit ending output outside the presented space", () => {
		const { runtime, temporary } = Effect.runSync(
			Effect.gen(function* () {
				const temporary = yield* spawnItemFx({
					itemUid: U.temporary,
					spaceUid: U.room3,
					position: {
						x: 1,
						y: 0,
					},
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 6 * SimulationStepMs,
				});
				return {
					temporary,
					runtime: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: multiSpaceTestConfig,
				}),
			),
		);
		const home = readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.home,
		});
		const remote = readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.room3,
		});
		expect(home).toBeDefined();
		expect(remote).toBeDefined();
		expect(runtime.currentSpace).toBe(home);
		expect(runtime.items.some((item) => item.id === temporary.id)).toBe(false);
		expect(
			runtime.items.some((item) => item.item.uid === U.log && item.location.space === remote),
		).toBe(true);
	});
});
