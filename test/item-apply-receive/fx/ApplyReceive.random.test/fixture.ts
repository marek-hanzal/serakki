import assert from "node:assert/strict";
import { Effect } from "effect";
import {
	InteractionTestUids as U,
	interactionCheckpointFn,
	createInteractionTestConfig,
	weightedInteractionOutput,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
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

export const createRandomFixtureFx = Effect.fn("createRandomFixtureFx")(function* (
	config: GameConfigSchema.Type,
	checkpoint: CheckpointSchema.Type = initialCheckpoint,
) {
	const fixture = yield* createDropFixtureFx(config, checkpoint);
	const interactionFn = () => {
		const before = fixture.readCheckpointFn(),
			source = before.state.items.find(({ id }) => id === 1001),
			target = before.state.items.find(({ id }) => id === 1002);
		assert.ok(source);
		assert.ok(target);
		const reply = fixture.commandFn({
			op: "internal.applyReceive",
			payload: {
				sourceItemId: source.id,
				sourceRevision: source.revision,
				targetItemId: target.id,
				targetRevision: target.revision,
			},
		});
		const after = fixture.readCheckpointFn();
		return {
			reply,
			output: after.state.items
				.filter((item) => !before.state.items.some((previous) => previous.id === item.id))
				.map(({ itemUid }) => itemUid),
		};
	};
	return {
		...fixture,
		interactionFn,
		repeatFn: (count: number) =>
			Array.from(
				{
					length: count,
				},
				() => {
					const value = interactionFn();
					assert.equal(value.reply.outcome.kind, "ok");
					return value.output;
				},
			),
		removeOutputsFn: () => {
			for (const item of fixture
				.readCheckpointFn()
				.state.items.filter(
					({ itemUid }) => itemUid === U.outputA || itemUid === U.outputB,
				))
				fixture.resultFn(
					fixture.commandFn({
						op: "cheat.removeItem",
						payload: {
							origin: {
								kind: "tool",
							},
							item: {
								itemId: item.id,
								revision: item.revision,
							},
						},
					}),
				);
		},
	};
});
