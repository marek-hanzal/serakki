import { describe, expect, it } from "vitest";
import { checkFn, controlsFn, readFn } from "./readTileActorsFx.active-jobs.test/fixture";

describe("active-job Board projection", () => {
	it.each([
		"job",
	] as const)(
		"reads hidden expired %s material without changing owner identity or actor order",
		(scope) => {
			const runtime = controlsFn(scope);
			expect(checkFn(runtime)).toEqual([]);
			const frozen = structuredClone(runtime);
			const before = readFn(runtime);
			expect(
				before.map(({ id, running, progressRatio, badgeCount }) => [
					id,
					running,
					progressRatio,
					badgeCount,
				]),
			).toEqual([
				[
					"item:0",
					false,
					0.5,
					1,
				],
				[
					"item:1",
					false,
					0.5,
					1,
				],
				[
					"item:2",
					false,
					1,
					1,
				],
				[
					"item:4",
					true,
					0.5,
					1,
				],
			]);
			const fresh = {
				...runtime,
				items: runtime.items.map((item) =>
					item.id === "material:expired"
						? {
								...item,
								schedule: {
									remainingDurationMs: 100,
								},
							}
						: item,
				),
			};
			expect(checkFn(fresh)).toEqual([]);
			expect(readFn(fresh)[0]).toEqual({
				...before[0],
				running: true,
			});
			expect(readFn(runtime)).toEqual(before);
			expect(runtime).toEqual(frozen);
		},
	);
});
