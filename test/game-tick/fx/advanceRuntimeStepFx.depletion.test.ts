import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

it("does not announce a queued job erased by another job's template outcome in the same step", () => {
	const base = createJobTestConfig();
	const forge = base.items.forge!;
	const config = GameConfigSchema.parse({
		...base,
		spaces: [
			...base.spaces,
			{
				atmosphereUid: "atmosphere:default",
				uid: "empty",
				title: "Empty",
				width: 5,
				height: 2,
				board: [],
			},
		],
		items: {
			...base.items,
			forge: {
				...constantConditions,
				...forge,
				lines: [
					{
						...forge.lines[0],
						input: [],
						outcome: {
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
						},
					},
				],
				production: forge.production,
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			for (const [id, x] of [
				[
					"owner:a",
					0,
				],
				[
					"owner:b",
					1,
				],
			] as const) {
				yield* spawnItemFx({
					id,
					itemUid: "forge",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x,
							y: 0,
						},
					},
				});
			}
			yield* enqueueLineFx({
				ownerItemId: "owner:a",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			const runtime = yield* readRuntimeFx();
			const before = {
				...runtime,
				jobs: [
					{
						id: "job:b",
						ownerItemId: "owner:b",
						lineUid: "line:forge:run",
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
						durationMs: 1_000,
						remainingMs: 0,
					},
				],
			};
			const step = yield* advanceRuntimeStepFx(before);
			return {
				runtime: step.runtime,
				events: projectCommittedEngineFactsFn({
					previousRuntime: before,
					runtime: step.runtime,
					facts: step.facts,
				}),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	expect(result.runtime.jobs).toEqual([]);
	expect(result.runtime.items).toEqual([]);
	expect(result.events.some((event) => event.type === "space:reset")).toBe(true);
	expect(
		result.events.some((event) => event.type === "job:completed" && event.jobId === "job:b"),
	).toBe(true);
	expect(result.events.some((event) => event.type === "job:started")).toBe(false);
});
