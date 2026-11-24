import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	itemOutputFn,
	sequenceFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import {
	InteractionRefs as R,
	attemptInteractionFx,
	boardItemFn,
	exactDropCommandFn,
	interactionCheckpointFn,
	interactionStateFn,
} from "~test/item-apply-receive/support/attemptInteractionFx";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";

const L = {
	lateBlock: 602,
	life: 701,
	lifeAvailable: 702,
	paid: 801,
	resetFirst: 901,
	touched: 902,
} as const;

describe("Apply/Receive atomicity", () => {
	it.effect(
		"rolls back busy source removal, paid work and Counter debit when the later output blocks",
		() =>
			Effect.gen(function* () {
				const config = createInteractionTestConfig({
					board: {
						width: 3,
						height: 1,
					},
					counters: [
						{
							uid: L.life,
							title: "Life",
						},
					],
					rule: {
						uid: L.lateBlock,
						on: "apply",
						selector: {
							type: "item",
							itemUid: U.target,
						},
						dragged: sequenceFn({
							type: "remove",
						}),
						receiver: {
							...sequenceFn(
								{
									type: "counter",
									counterUid: L.life,
									delta: -1,
								},
								itemOutputFn({
									quantity: 3,
								}),
							),
							available: L.lifeAvailable,
						},
					},
					items: [
						{
							uid: U.target,
							counters: [
								{
									uid: L.life,
									initial: 1,
									min: 0,
								},
							],
						},
					],
				});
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
				config.items[U.source].production = {
					lines: [
						{
							uid: L.paid,
							title: "Paid",
							ui: "default",
							runtimeMs: 1000,
							input: [],
							outcome: {
								type: "sequence",
								outcome: [],
							},
						},
					],
				};
				const state = interactionStateFn([
					boardItemFn(R.source, U.source, 0),
					{
						...boardItemFn(R.target, U.target, 1),
						counters: {
							[L.life]: {
								min: 0,
								value: 1,
							},
						},
					},
					boardItemFn(
						{
							id: 1003,
							revision: 2003,
						},
						U.blocker,
						2,
					),
				]);
				state.jobs = [
					{
						id: 3001,
						ownerItemId: R.source.id,
						productionUid: L.paid,
						durationMs: 1000,
						remainingMs: 600,
					},
				];
				const { before, after, attempt } = yield* attemptInteractionFx(config, state);
				expect(attempt).toMatchObject({
					kind: "reject",
					reason: "blocked",
				});
				expect(after).toEqual(before);
			}),
	);
	it.effect(
		"rejects the whole interaction when the first branch resets away the second branch's subject",
		() =>
			Effect.gen(function* () {
				// Apply runs Dragged first; its origin reset discards the Target before the receiver runs.
				const config = createInteractionTestConfig({
					board: {
						width: 3,
						height: 1,
					},
					counters: [
						{
							uid: L.touched,
							title: "Touched",
						},
					],
					rule: {
						uid: L.resetFirst,
						on: "apply",
						selector: {
							type: "item",
							itemUid: U.target,
						},
						dragged: sequenceFn({
							type: "space-reset",
							spaceUid: U.home,
						}),
						receiver: sequenceFn({
							type: "counter",
							counterUid: L.touched,
							delta: 1,
						}),
					},
					items: [
						{
							uid: U.target,
							counters: [
								{
									uid: L.touched,
									initial: 0,
									min: 0,
								},
							],
						},
					],
				});
				const fixture = yield* createDropFixtureFx(
					config,
					interactionCheckpointFn(
						interactionStateFn([
							boardItemFn(R.source, U.source, 0),
							{
								...boardItemFn(R.target, U.target, 1),
								counters: {
									[L.touched]: {
										min: 0,
										value: 0,
									},
								},
							},
						]),
					),
				);
				const previousBoard = fixture.observeBoardFn();
				const before = fixture.readCheckpointFn();
				const source = before.state.items.find(({ id }) => id === R.source.id);
				const target = before.state.items.find(({ id }) => id === R.target.id);
				if (!source || !target)
					throw new Error("Expected exact authored interaction participants.");
				const { result } = fixture.dropFn(exactDropCommandFn(source, target));
				const after = fixture.readCheckpointFn();
				expect(result).toEqual({
					kind: "reject",
					reason: "blocked",
					itemId: R.source.id,
					targetItemId: R.target.id,
				});
				expect(after.state).toEqual(before.state);
				expect(after.random).toEqual(before.random);
				expect(after.sequence).toBe(before.sequence);
				expect(fixture.viewFn(previousBoard).hints).toEqual([]);
			}),
	);
});
