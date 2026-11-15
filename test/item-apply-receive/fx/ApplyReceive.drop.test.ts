import {
	InteractionTestUids as U,
	interactionCheckpointFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import {
	createInteractionTestConfig,
	exactDropCommandFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";

const L = {
	fullBoardUse: 601,
	firstApply: 602,
	laterApply: 603,
	shadowReceive: 604,
	staleRemove: 605,
} as const;
const makeState = ({
	sourceLocation = {
		space: 1,
		position: {
			x: 0,
			y: 0,
		},
	},
	targetLocation = {
		space: 1,
		position: {
			x: 1,
			y: 0,
		},
	},
}: {
	sourceLocation?: StateSchema.Type["items"][number]["location"];
	targetLocation?: StateSchema.Type["items"][number]["location"];
} = {}) =>
	({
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
		items: [
			{
				id: 1001,
				revision: 2001,
				itemUid: U.source,
				location: sourceLocation,
			},
			{
				id: 1002,
				revision: 2002,
				itemUid: U.target,
				location: targetLocation,
			},
		],
		jobs: [],
	}) satisfies StateSchema.Type;

const runInteractionFx = () =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		const source = before.items.find((item) => item.id === 1001);
		const target = before.items.find((item) => item.id === 1002);
		if (source === undefined || target === undefined) {
			return yield* Effect.die(new Error("Expected interaction participants."));
		}
		const interaction = yield* dropItemFx(exactDropCommandFn(source, target));
		const after = yield* readRuntimeFx();
		const transition = yield* (yield* CommittedTransitionsFx).read;
		return {
			after,
			before,
			interaction,
			transition,
		};
	});

describe("Apply/Receive drops", () => {
	it("reuses the tool's own cell when a use drop has no closer free cell on a full board", () => {
		const result = Effect.runSync(
			runInteractionFx().pipe(
				useGameFx({
					config: createInteractionTestConfig({
						board: {
							width: 2,
							height: 1,
						},
						rule: {
							uid: L.fullBoardUse,
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: U.target,
							},
							dragged: {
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
														type: "item",
														subject: "self",
														placement: "drop",
													},
												],
											},
										],
									},
								],
							},
						},
					}),
					checkpoint: interactionCheckpointFn(makeState()),
				}),
			),
		);
		const sourceBefore = result.before.items.find((item) => item.id === 1001);
		const sourceAfter = result.after.items.find((item) => item.id === 1001);
		expect(result.interaction.kind).toBe("interaction");
		expect(sourceAfter?.location).toEqual(sourceBefore?.location);
		expect(result.after.items).toHaveLength(2);
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: GameEventEnumSchema.enum.ItemPlaced,
				itemId: 1001,
				originItemId: 1001,
				location: sourceBefore?.location,
			}),
		);
	});

	it("lets first Apply Any shadow later Apply and Receive without synthesizing the reverse direction", () => {
		const config = createInteractionTestConfig({
			rule: [
				{
					uid: L.firstApply,
					on: "apply" as const,
					selector: {
						type: "any",
					},
					dragged: {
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
												type: "item",
												subject: "self",
												placement: "drop",
											},
										],
									},
								],
							},
						],
					},
				},
				{
					uid: L.laterApply,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.target,
					},
					dragged: {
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
												type: "item",
												subject: "self",
												placement: "drop",
											},
										],
									},
								],
							},
						],
					},
					receiver: {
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
												type: "replace",
												itemUid: U.result,
											},
										],
									},
								],
							},
						],
					},
				},
			],
		});
		config.items[U.target].interactions = [
			{
				uid: L.shadowReceive,
				on: "receive",
				selector: {
					type: "any",
				},
			},
		];
		const result = Effect.runSync(
			Effect.gen(function* () {
				const forward = yield* runInteractionFx();
				const reverseBefore = yield* readRuntimeFx();
				const reverseSource = reverseBefore.items.find((item) => item.id === 1002);
				const reverseTarget = reverseBefore.items.find((item) => item.id === 1001);
				if (reverseSource === undefined || reverseTarget === undefined) {
					return yield* Effect.die(new Error("Expected reverse participants."));
				}
				const reverse = yield* dropItemFx(exactDropCommandFn(reverseSource, reverseTarget));
				return {
					forward,
					reverse,
					reverseSource,
					reverseTarget,
					reverseAfter: yield* readRuntimeFx(),
					reverseEvents: (yield* (yield* CommittedTransitionsFx).read).events,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint: interactionCheckpointFn(makeState()),
				}),
			),
		);

		expect(result.forward.interaction).toMatchObject({
			kind: "interaction",
			interactionUid: config.items[U.source].interactions?.[0].uid,
			on: "apply",
		});
		expect(result.forward.after.items.find((item) => item.id === 1002)?.item.uid).toBe(
			U.target,
		);
		expect(result.reverse.kind).toBe("swap");
		const swappedSource = result.reverseAfter.items.find(
			(item) => item.id === result.reverseSource.id,
		);
		const swappedTarget = result.reverseAfter.items.find(
			(item) => item.id === result.reverseTarget.id,
		);
		expect(swappedSource?.location).toEqual(result.reverseTarget.location);
		expect(swappedTarget?.location).toEqual(result.reverseSource.location);
		expect(result.reverseEvents.map(({ type }) => type)).toEqual([
			GameEventEnumSchema.enum.ItemSwapped,
		]);
	});

	it("rejects an exact stale source revision before applying the matching interaction", () => {
		const config = createInteractionTestConfig({
			rule: {
				uid: L.staleRemove,
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: U.target,
				},
				dragged: {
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
											type: "remove",
										},
									],
								},
							],
						},
					],
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const runtime = yield* readRuntimeFx();
				const source = runtime.items.find((item) => item.id === 1001);
				const target = runtime.items.find((item) => item.id === 1002);
				if (source === undefined || target === undefined) {
					return yield* Effect.die(new Error("Expected participants."));
				}
				const command = exactDropCommandFn(source, target);
				const drop = yield* dropItemFx({
					...command,
					source: {
						...command.source,
						revision: 9999,
					},
				});
				return {
					after: yield* readRuntimeFx(),
					before: runtime,
					drop,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint: interactionCheckpointFn(makeState()),
				}),
			),
		);

		expect(result.drop).toMatchObject({
			kind: "reject",
			reason: "stale-source",
			itemId: 1001,
			targetItemId: 1002,
		});
		expect(result.after).toEqual(result.before);
	});
});
