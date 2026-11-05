import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

it("commits a production template reset without resurrecting captured reserved material", () => {
	const config = createJobTestConfig();
	config.spaces = [
		...config.spaces,
		{
			conditions: [],
			lines: [],
			atmosphereUid: "atmosphere:default",
			uid: "empty",
			mask: [],
			title: "Empty",
			width: 2,
			height: 2,
			board: [],
		},
	];
	config.items.forge!.lines[0]!.outcome = {
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				...constantOutcomeConditions,
				roll: [
					{
						chance: 1,
						outcome: [
							{
								type: "space-reset",
								spaceUid: "empty",
								...constantOutcomeConditions,
							},
						],
					},
				],
			},
		],
	};
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* prepareJobLineFx();
			yield* startLineFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			expect(
				(yield* readRuntimeFx()).items.some((item) => item.location.scope === "reserved"),
			).toBe(true);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 5000,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.items).toEqual([]);
			expect(runtime.jobs).toEqual([]);
			expect(runtime.jobQueue).toEqual([]);
			expect(runtime.spaceUidByInstance).toEqual({
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "empty",
			});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
