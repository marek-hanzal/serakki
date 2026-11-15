import {
	InteractionTestUids as U,
	interactionCheckpointFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { Effect } from "effect";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import {
	createInteractionTestConfig,
	weightedInteractionOutput,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { commitInteractionFx } from "~test/item-apply-receive/support/commitInteractionFx";

const L = {
	apply: 601,
	life: 701,
	lifeAvailable: 702,
} as const;
export const createConfigFn = (small = false) => {
	const config = createInteractionTestConfig({
		board: {
			width: small ? 4 : 20,
			height: small ? 1 : 20,
		},
		rule: {
			uid: L.apply,
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: U.target,
			},
			dragged: InteractionBranchSchema.parse({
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
	config.counters = [
		{
			uid: L.life,
			title: "Life",
		},
	];
	config.items[U.target].counters = [
		{
			uid: L.life,
			initial: 32,
			min: 0,
		},
	];
	config.items[U.source].conditions.push(
		ConditionSchema.parse({
			uid: L.lifeAvailable,
			title: "Life available",
			root: {
				type: "counter",
				counterUid: L.life,
				min: 1,
			},
		}),
	);
	config.items[U.source].interactions![0].receiver = {
		type: "sequence",
		available: L.lifeAvailable,
		outcome: [
			{
				type: "counter",
				counterUid: L.life,
				delta: -1,
			},
		],
	};
	return config;
};
export const initialCheckpoint = interactionCheckpointFn(
	StateSchema.parse({
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: 1,
		spaces: [
			{
				id: 1,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
		],
		jobs: [],
		items: [
			{
				id: 1001,
				revision: 2001,
				itemUid: U.source,

				location: {
					space: 1,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
			{
				id: 1002,
				revision: 2002,
				itemUid: U.target,
				counters: {
					[L.life]: {
						min: 0,
						value: 32,
					},
				},

				location: {
					space: 1,
					position: {
						x: 1,
						y: 0,
					},
				},
			},
		],
	}),
);
export const interactionFx = () =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		yield* commitInteractionFx(1001, 1002);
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
		const checkpoint = yield* (yield* RuntimeStoreFx).readCheckpoint;
		return CheckpointSchema.parse(JSON.parse(JSON.stringify(checkpoint)));
	});
export const removeOutputsFx = () =>
	Effect.gen(function* () {
		const runtime = yield* readRuntimeFx();
		for (const item of runtime.items.filter(
			(item) => item.item.uid === U.outputA || item.item.uid === U.outputB,
		)) {
			yield* removeRuntimeItemForTestFx({
				itemId: item.id,
				revision: item.revision,
			});
		}
	});
