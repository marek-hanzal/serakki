import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readTileActorsFx } from "~/tile-presentation/fx/readTileActorsFx";
import {
	checkFn,
	config,
	controlsFn,
	fixtureFn,
	game,
	readFn,
} from "./readTileActorsFx.active-jobs.test/fixture";

describe("active-job Board projection", () => {
	it.each([
		"job",
		"reserved",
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

	it("reads only the last active job for each actor even with malformed earlier and duplicate job identities", () => {
		const runtime = fixtureFn(1, 2);
		const job = runtime.jobs[0];
		// Resolver precedence remains defined for transient malformed snapshots too.
		const duplicate = {
			...runtime,
			jobs: [
				{
					...job,
					lineUid: "missing",
				},
				{
					...job,
					remainingMs: 0,
				},
			],
		};
		expect(readFn(duplicate)[0]).toMatchObject({
			id: job.ownerItemId,
			running: false,
			progressRatio: 1,
			badgeCount: 2,
		});
	});

	it("keeps first visible actor failure ahead of later actors while ignoring jobs for hidden owners", () => {
		const runtime = fixtureFn(2, 3);
		const malformed = {
			...runtime,
			jobs: [
				{
					...runtime.jobs[0],
					lineUid: "first-missing",
				},
				{
					...runtime.jobs[1],
					lineUid: "later-missing",
				},
				{
					...runtime.jobs[1],
					id: "hidden-job",
					ownerItemId: "item:2",
					lineUid: "hidden-missing",
				},
			],
		};
		const error = Effect.runSync(
			Effect.flip(
				readTileActorsFx({
					game,
					runtime: malformed,
				}).pipe(Effect.provideService(GameConfigFx, config)),
			),
		);
		expect(error).toMatchObject({
			_tag: "LineNotFoundError",
			itemId: "item:0",
			lineUid: "first-missing",
		});
		expect(
			readFn({
				...malformed,
				jobs: malformed.jobs.slice(2),
			}).map(({ id }) => id),
		).toEqual([
			"item:0",
			"item:1",
		]);
	});
});
