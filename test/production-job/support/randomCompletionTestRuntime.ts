import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Effect } from "effect";

import type { JobSchema } from "~/production-job/schema/JobSchema";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const RandomCompletionTestUids = {
	blocker: 201,
	outputA: 202,
	outputB: 203,
} as const;
const B = RandomCompletionTestUids;
const conditionsFn = (item: ItemSchema.Type, firstUid: number) =>
	item.conditions.map((condition, index) => ({
		...condition,
		uid: firstUid + index * 2,
		root:
			condition.root.type === "group"
				? {
						...condition.root,
						uid: firstUid + index * 2 + 1,
					}
				: condition.root,
	}));
export const createRandomCompletionConfig = () => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge];
	const line = forge.production!.lines[0];
	if (line === undefined) throw new Error("Expected producer line fixture.");

	return GameConfigSchema.parse({
		...base,
		counters: [],
		spaces: base.spaces.map((space) => ({
			...space,
			width: 3,
			height: 2,
		})),
		meta: {
			...base.meta,
			defaultSpaceSize: {
				width: 3,
				height: 2,
			},
		},
		items: {
			...base.items,
			[B.blocker]: {
				...base.items[U.tool],
				conditions: conditionsFn(base.items[U.tool], 5001),
				uid: B.blocker,
				title: "Blocker",
				description: "Fills completion capacity.",
			},
			[B.outputA]: {
				...base.items[U.tool],
				conditions: conditionsFn(base.items[U.tool], 5101),
				uid: B.outputA,
				title: "Output A",
				description: "First deterministic completion alternative.",
			},
			[B.outputB]: {
				...base.items[U.tool],
				conditions: conditionsFn(base.items[U.tool], 5201),
				uid: B.outputB,
				title: "Output B",
				description: "Second deterministic completion alternative.",
			},
			[U.forge]: {
				...forge,
				production: {
					...forge.production!,
					lines: forge.production!.lines.map((production) => ({
						...production,
						...line,
						input: [],
						runWhile: undefined,
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													subject: "item" as const,
													type: "item" as const,
													itemUid: B.outputA,
													placement: "random",
													quantity: {
														min: 1,
														max: 3,
													},
												},
											],
										},
									],
								},
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													subject: "item" as const,
													type: "item" as const,
													itemUid: B.outputB,
													placement: "random",
													quantity: {
														min: 1,
														max: 3,
													},
												},
											],
										},
									],
								},
							],
						},
						uid: production.uid,
					})),
				},
			},
		},
		groups: [],
	});
};

export const prepareRandomCompletionRuntimeFx = Effect.fn("prepareRandomCompletionRuntimeFx")(
	function* () {
		const owner = yield* spawnItemFx({
			itemUid: U.forge,
			spaceUid: U.home,
			position: {
				x: 0,
				y: 0,
			},
		});
		for (let y = 0; y < 2; y += 1) {
			for (let x = 0; x < 3; x += 1) {
				if (x === 0 && y === 0) continue;
				yield* spawnItemFx({
					itemUid: B.blocker,
					spaceUid: U.home,
					position: {
						x,
						y,
					},
				});
			}
		}
		yield* startLineFx({
			ownerItemId: owner.id,
			productionUid: U.line,
		});
		const runtime = yield* readRuntimeFx();
		const liveJob = runtime.jobs[0];
		if (liveJob === undefined) throw new Error("Expected active completion job.");
		const job = {
			...liveJob,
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
			items: fullRuntime.items.filter((item) => item.item.uid !== B.blocker),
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
		.filter((item) => item.item.uid === B.outputA || item.item.uid === B.outputB)
		.map((item) => ({
			itemId: item.item.uid,
			location: item.location,
		}))
		.sort((first, second) => JSON.stringify(first).localeCompare(JSON.stringify(second)));
