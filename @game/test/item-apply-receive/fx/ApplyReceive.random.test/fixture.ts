import assert from "node:assert/strict";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { Effect } from "effect";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	itemOutputFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import {
	InteractionRefs as R,
	boardItemFn,
	interactionCheckpointFn,
	interactionStateFn,
} from "~test/item-apply-receive/support/attemptInteractionFx";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
const L = {
	apply: 601,
	life: 701,
	lifeAvailable: 702,
} as const;
/** Two equally weighted sets each draw a pair of one Output kind, then the Source drops itself. */
const weightedSetFn = (itemUid: number, chance: number) => ({
	type: "roll" as const,
	weight: 1,
	roll: [
		{
			chance,
			outcome: [
				itemOutputFn({
					itemUid,
					quantity: 2,
				}),
			],
		},
		{
			chance: 100,
			outcome: [
				{
					type: "item" as const,
					subject: "self" as const,
					placement: "drop" as const,
				},
			],
		},
	],
});
export const createConfigFn = (small = false) =>
	createInteractionTestConfig({
		board: {
			width: small ? 4 : 20,
			height: small ? 1 : 20,
		},
		counters: [
			{
				uid: L.life,
				title: "Life",
			},
		],
		rule: {
			uid: L.apply,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.target,
			},
			dragged: InteractionBranchSchema.parse({
				type: "roll-set",
				sets: [
					weightedSetFn(U.outputA, small ? 100 : 50),
					weightedSetFn(U.outputB, small ? 100 : 50),
				],
			}),
			receiver: {
				type: "sequence",
				available: L.lifeAvailable,
				outcome: [
					{
						type: "counter",
						counterUid: L.life,
						delta: -1,
					},
				],
			},
		},
		items: [
			{
				uid: U.source,
				conditions: [
					{
						uid: L.lifeAvailable,
						title: "Life available",
						root: {
							type: "counter",
							counterUid: L.life,
							min: 1,
						},
					},
				],
			},
			{
				uid: U.target,
				counters: [
					{
						uid: L.life,
						initial: 32,
						min: 0,
					},
				],
			},
		],
	});
export const initialCheckpoint = interactionCheckpointFn(
	interactionStateFn([
		boardItemFn(R.source, U.source, 0),
		{
			...boardItemFn(R.target, U.target, 1),
			counters: {
				[L.life]: {
					min: 0,
					value: 32,
				},
			},
		},
	]),
);

export const createRandomFixtureFx = Effect.fn("createRandomFixtureFx")(function* (
	config: GameConfigSchema.Type,
	checkpoint: CheckpointSchema.Type = initialCheckpoint,
) {
	const fixture = yield* createDropFixtureFx(config, checkpoint);
	const interactionFn = () => {
		const before = fixture.readCheckpointFn(),
			source = before.state.items.find(({ id }) => id === R.source.id),
			target = before.state.items.find(({ id }) => id === R.target.id);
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
				fixture.resultFn(fixture.removeFn(item.id));
		},
	};
});
