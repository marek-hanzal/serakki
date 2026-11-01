import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import {
	createMergeTestConfig,
	weightedMergeOutput,
} from "~test/item-merge/support/createMergeTestConfig";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";

export const createConfigFn = (small = false) =>
	createMergeTestConfig({
		lines: [
			{
				uid: "merge-line:337f30eda5f621d5b8ef5fce:dragged",
				title: "dragged Merge",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: OutcomeTableSchema.parse(
					weightedMergeOutput().map((set) => ({
						...set,
						roll: [
							...set.roll,
							{
								type: "guaranteed",
								outcome: [
									{
										type: "item",
										subject: "self",
										placement: "drop",
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					})),
				),
			},
		],
		board: {
			width: small ? 4 : 20,
			height: small ? 1 : 20,
		},
		rule: {
			uid: "merge:337f30eda5f621d5b8ef5fce",
			on: "dragged" as const,
			first: "target",
			target: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
				{
					lineUid: "merge-line:337f30eda5f621d5b8ef5fce:dragged",
					weight: 1,
				},
			],
		},
	});
export const initialState = StateSchema.parse({
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	},
	jobs: [],
	jobQueue: [],
	items: [
		{
			id: "reusable-source",
			itemUid: "source",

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
		},
		{
			id: "stable-target",
			itemUid: "target",

			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 1,
					y: 0,
				},
			},
		},
	],
});
export const mergeFx = () =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		const source = before.items.find((item) => item.id === "reusable-source")!;
		const target = before.items.find((item) => item.id === "stable-target")!;
		yield* mergeItemsFx({
			sourceItemId: source.id,
			sourceRevision: source.revision,
			targetItemId: target.id,
			targetRevision: target.revision,
		});
		const after = yield* readRuntimeFx();
		return after.items
			.filter((item) => !before.items.some((previous) => previous.id === item.id))
			.map((item) => item.item.uid);
	});
export const repeatFx = (count: number) =>
	Effect.forEach(
		Array.from({
			length: count,
		}),
		() => mergeFx(),
	);
export const saveFx = () =>
	Effect.gen(function* () {
		const runtime = yield* readRuntimeFx();
		return StateSchema.parse(
			JSON.parse(
				JSON.stringify(
					fromRuntimeFn({
						runtime,
					}),
				),
			),
		);
	});
export const removeOutputsFx = () =>
	Effect.gen(function* () {
		const runtime = yield* readRuntimeFx();
		for (const item of runtime.items.filter((item) => item.item.uid.startsWith("output:"))) {
			yield* removeRuntimeItemForTestFx({
				itemId: item.id,
				revision: item.revision,
			});
		}
	});
