import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { useGameFx } from "~test/support/useGameFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";

describe("startLineRuntimeFx", () => {
	it("atomically starts one job from the accepted consume and reserve plan", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const before = yield* readRuntimeFx();
				const consumedSource = before.items.find(
					(item) => item.item.uid === "water" && item.location.scope === "input",
				);
				if (consumedSource === undefined) {
					return yield* Effect.die(new Error("Expected stored water input."));
				}

				const [job, runtime, facts] = yield* startLineRuntimeFx({
					ownerItemId: "runtime:forge",
					lineUid: "line:forge:run",
					runtime: before,
				});

				return {
					consumedSource,
					facts,
					job,
					runtime,
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(),
				}),
			),
		);

		expect(result.runtime.jobs).toEqual([
			result.job,
		]);
		expect(
			result.runtime.items.find(
				(item) => item.item.uid === "water" && item.location.scope === "job",
			),
		).toMatchObject({
			location: {
				jobId: result.job.id,
				scope: "job",
			},
		});
		expect(
			result.runtime.items.find(
				(item) => item.item.uid === "tool" && item.location.scope === "reserved",
			),
		).toMatchObject({
			location: {
				jobId: result.job.id,
				scope: "reserved",
			},
		});
		expect(result.facts).toContainEqual({
			type: GameEventEnumSchema.enum.ItemConsumed,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			sourceItemId: result.consumedSource.id,
			itemUid: "water",
			sourceLocation: result.consumedSource.location,
		});
	});
});
