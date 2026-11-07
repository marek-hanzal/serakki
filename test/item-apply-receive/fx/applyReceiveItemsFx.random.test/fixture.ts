import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import {
	createInteractionTestConfig,
	weightedInteractionOutput,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";

export const createConfigFn = (small = false) => {
	const config = createInteractionTestConfig({
		board: {
			width: small ? 4 : 20,
			height: small ? 1 : 20,
		},
		rule: {
			uid: "interaction:337f30eda5f621d5b8ef5fce",
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: "target",
			},
			dragged: DirectOutcomePlanSchema.parse({
				type: "roll-set",
				sets: weightedInteractionOutput().sets.map((set) => ({
					...set,
					roll: [
						...readOutcomeRollsFn(set).map((roll) => ({
							...roll,
							chance: small ? 1 : 0.5,
						})),
						{
							chance: 1,
							outcome: [
								{
									type: "item",
									subject: "self",
									placement: "drop",
								},
							],
						},
					],
				})),
			}),
		},
	});
	config.items.target.counters = [
		{
			uid: "life",
			title: "Life",
			initial: 32,
			min: 0,
		},
	];
	config.items.source.conditions.push(
		ConditionSchema.parse({
			uid: "life-available",
			title: "Life available",
			root: {
				type: "counter",
				counterUid: "life",
				min: 1,
			},
		}),
	);
	config.items.source.interactions![0].receiver = {
		type: "sequence",
		available: "life-available",
		outcome: [
			{
				type: "counter",
				target: {
					type: "self",
				},
				counterUid: "life",
				delta: -1,
			},
		],
	};
	return config;
};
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
			counters: {
				life: {
					value: 32,
				},
			},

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
export const interactionFx = () =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		const source = before.items.find((item) => item.id === "reusable-source")!;
		const target = before.items.find((item) => item.id === "stable-target")!;
		yield* applyReceiveItemsFx({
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
		() => interactionFx(),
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
