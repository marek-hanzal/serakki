import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import {
	queueRuntimeFn,
	readActorFn,
	readActorsFx,
} from "./readGameBoardActorsFx.queue.test/fixture";

describe("readGameBoardActorsFx active Jobs snapshot", () => {
	it("keeps interleaved work attached to its exact owner across Spaces", () => {
		const runtime = RuntimeSchema.parse({
			...queueRuntimeFn(),
			jobs: [
				{
					id: "job:b",
					ownerItemId: "b",
					productionUid: "timed",
					durationMs: 1000,
					remainingMs: 800,
				},
				{
					id: "job:a",
					ownerItemId: "a",
					productionUid: "timed",
					durationMs: 1000,
					remainingMs: 500,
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
		});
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
		});
		expect(hidden.progressRatio).toBeCloseTo(0.2);
	});
});
