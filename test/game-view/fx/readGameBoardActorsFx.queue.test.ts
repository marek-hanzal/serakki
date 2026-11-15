import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import {
	queueRuntimeFn,
	readActorFn,
	readActorsFx,
	QueueTestUids as U,
} from "./readGameBoardActorsFx.queue.test/fixture";

describe("readGameBoardActorsFx active Jobs snapshot", () => {
	it("keeps interleaved work attached to its exact owner across Spaces", () => {
		const initial = queueRuntimeFn();
		const first = initial.items[0]!;
		const second = initial.items[1]!;
		const third = initial.items[2]!;
		const runtime = RuntimeSchema.parse({
			...initial,
			jobs: [
				{
					id: 9,
					ownerItemId: second.id,
					productionUid: U.timed,
					durationMs: 1000,
					remainingMs: 800,
				},
				{
					id: 10,
					ownerItemId: first.id,
					productionUid: U.timed,
					durationMs: 1000,
					remainingMs: 500,
				},
			],
		});
		const actors = Effect.runSync(readActorsFx(runtime));
		expect(actors.map((actor) => actor.id)).toEqual([
			first.id,
			third.id,
		]);
		expect(actors[0]).toMatchObject({
			running: true,
			progressRatio: 0.5,
		});
		const remote = readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.remote,
		});
		if (remote === undefined) throw new Error("Expected the declared remote row");
		const hidden = readActorFn(
			{
				...runtime,
				currentSpace: remote,
			},
			second.id,
		);
		expect(hidden).toMatchObject({
			running: true,
		});
		expect(hidden.progressRatio).toBeCloseTo(0.2);
	});
});
