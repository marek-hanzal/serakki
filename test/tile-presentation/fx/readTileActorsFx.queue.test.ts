import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import {
	queueRuntimeFn,
	readActorFn,
	readActorsFx,
	runtimeItemFn,
} from "./readTileActorsFx.queue.test/fixture";

describe("readTileActorsFx queue snapshot", () => {
	it("keeps interleaved work attached to its exact owner across Spaces and departed owners", () => {
		const runtime = RuntimeSchema.parse({
			...queueRuntimeFn(),
			items: [
				...queueRuntimeFn().items,
				{
					...runtimeItemFn("departed"),
					remainingUnits: 0,
					location: {
						scope: "terminal",
						origin: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 4,
								y: 0,
							},
						},
					},
				},
			],
			jobs: [
				{
					id: "job:b",
					ownerItemId: "b",
					lineUid: "timed",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "timed",
					}),
					durationMs: 1000,
					remainingMs: 800,
				},
				{
					id: "job:a",
					ownerItemId: "a",
					lineUid: "timed",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "timed",
					}),
					durationMs: 1000,
					remainingMs: 500,
				},
				{
					id: "job:departed",
					ownerItemId: "departed",
					lineUid: "timed",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "timed",
					}),
					durationMs: 1000,
					remainingMs: 100,
				},
			],
			jobQueue: [
				{
					id: "request:a:1",
					ownerItemId: "a",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "instant",
					}),
				},
				{
					id: "request:b",
					ownerItemId: "b",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "timed",
					}),
				},
				{
					id: "request:a:2",
					ownerItemId: "a",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "timed",
					}),
				},
			],
		});
		const actors = Effect.runSync(readActorsFx(runtime));
		expect(actors.map((a) => a.id)).toEqual([
			"a",
			"c",
		]);
		expect(actors[0]).toMatchObject({
			running: true,
			progressRatio: 0.5,
			badgeCount: 3,
		});
		expect(actors[1]?.badgeCount).toBeUndefined();
		const hidden = readActorFn(
			{
				...runtime,
				currentSpace: readSpaceInstanceIdFn({
					spaceUid: "remote",
				}),
			},
			"b",
		);
		expect(hidden).toMatchObject({
			running: true,
			badgeCount: 2,
		});
		expect(hidden.progressRatio).toBeCloseTo(0.2);
	});
});
