import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";

import type { JobSchema } from "~/production-job/schema/JobSchema";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

const stableJobId = "job:completion-random-test";

export const createRandomCompletionConfig = () => {
	const base = createJobTestConfig(1);
	const forge = base.items.forge;
	const line = forge.lines[0];
	if (line === undefined) throw new Error("Expected producer line fixture.");

	return GameConfigSchema.parse({
		...base,
		spaces: base.spaces.map((space) => ({
			...space,
			width: 3,
			height: 2,
		})),
		meta: {
			...base.meta,
			board: {
				width: 3,
				height: 2,
			},
		},
		items: {
			...base.items,
			blocker: {
				...constantConditions,
				...base.items.tool,
				uid: "blocker",
				title: "Blocker",
				description: "Fills completion capacity.",
			},
			outputA: {
				...constantConditions,
				...base.items.tool,
				uid: "outputA",
				title: "Output A",
				description: "First deterministic completion alternative.",
			},
			outputB: {
				...constantConditions,
				...base.items.tool,
				uid: "outputB",
				title: "Output B",
				description: "Second deterministic completion alternative.",
			},
			forge: {
				...constantConditions,
				...forge,
				lines: [
					{
						...constantLineConditions,
						...line,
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
													subject: "item" as const,
													type: "item" as const,
													itemUid: "outputA",
													placement: "random",
													quantity: {
														min: 1,
														max: 3,
													},
													...constantOutcomeConditions,
												},
											],
										},
									],
								},
								{
									type: "roll",
									weight: 1,
									...constantOutcomeConditions,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													subject: "item" as const,
													type: "item" as const,
													itemUid: "outputB",
													placement: "random",
													quantity: {
														min: 1,
														max: 3,
													},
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
};

export const prepareRandomCompletionRuntimeFx = Effect.fn("prepareRandomCompletionRuntimeFx")(
	function* () {
		yield* spawnItemFx({
			id: "runtime:random-forge",
			itemUid: "forge",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		});
		let blockerIndex = 0;
		for (let y = 0; y < 2; y += 1) {
			for (let x = 0; x < 3; x += 1) {
				if (x === 0 && y === 0) continue;
				yield* spawnItemFx({
					id: `runtime:random-blocker:${blockerIndex}`,
					itemUid: "blocker",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x,
							y,
						},
					},
				});
				blockerIndex += 1;
			}
		}
		yield* startLineFx({
			ownerItemId: "runtime:random-forge",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:forge:run",
			}),
		});
		const runtime = yield* readRuntimeFx();
		const liveJob = runtime.jobs[0];
		if (liveJob === undefined) throw new Error("Expected active completion job.");
		const job = {
			...liveJob,
			id: stableJobId,
			remainingMs: 0,
		} satisfies JobSchema.Type;
		const fullRuntime = {
			...runtime,
			jobs: [
				job,
			],
		} satisfies RuntimeSchema.Type;
		const freeRuntime = {
			...fullRuntime,
			items: fullRuntime.items.filter((item) => item.item.uid !== "blocker"),
		} satisfies RuntimeSchema.Type;

		return {
			freeRuntime,
			fullRuntime,
			job,
		};
	},
);

export const projectRandomCompletionItems = (runtime: RuntimeSchema.Type) =>
	runtime.items
		.filter((item) => item.item.uid === "outputA" || item.item.uid === "outputB")
		.map((item) => ({
			itemId: item.item.uid,
			location: item.location,
		}))
		.sort((first, second) => JSON.stringify(first).localeCompare(JSON.stringify(second)));
