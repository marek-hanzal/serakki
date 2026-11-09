import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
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

const makeState = ({
	sourceLocation = {
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	},
	targetLocation = {
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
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
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		},
		items: [
			{
				id: "runtime:source",
				itemUid: "source",
				location: sourceLocation,
			},
			{
				id: "runtime:target",
				itemUid: "target",
				location: targetLocation,
			},
		],
		jobs: [],
	}) satisfies StateSchema.Type;

const runInteractionFx = () =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		const source = before.items.find((item) => item.id === "runtime:source");
		const target = before.items.find((item) => item.id === "runtime:target");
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
							uid: "interaction:6beca7a7b4476860b4d03b3b",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "target",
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
					state: makeState(),
				}),
			),
		);
		const sourceBefore = result.before.items.find((item) => item.id === "runtime:source");
		const sourceAfter = result.after.items.find((item) => item.id === "runtime:source");
		expect(result.interaction.kind).toBe("interaction");
		expect(sourceAfter?.location).toEqual(sourceBefore?.location);
		expect(result.after.items).toHaveLength(2);
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: GameEventEnumSchema.enum.ItemPlaced,
				itemId: "runtime:source",
				originItemId: "runtime:source",
				location: sourceBefore?.location,
			}),
		);
	});

	it("lets first Apply Any shadow later Apply and Receive without synthesizing the reverse direction", () => {
		const config = createInteractionTestConfig({
			rule: [
				{
					uid: "interaction:f6b0b7ee3ce8cfa29a1987f3",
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
					uid: "interaction:f76292976ab463d098d32fb4",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "target",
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
												itemUid: "result",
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
		config.items.target.interactions = [
			{
				uid: "receive-shadowed",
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
				const reverseSource = reverseBefore.items.find(
					(item) => item.id === "runtime:target",
				);
				const reverseTarget = reverseBefore.items.find(
					(item) => item.id === "runtime:source",
				);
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
					state: makeState(),
				}),
			),
		);

		expect(result.forward.interaction).toMatchObject({
			kind: "interaction",
			interactionUid: config.items.source.interactions?.[0].uid,
			on: "apply",
		});
		expect(
			result.forward.after.items.find((item) => item.id === "runtime:target")?.item.uid,
		).toBe("target");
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
				uid: "interaction:51335f50d0255b2bc1c7294f",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: "target",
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
				const source = runtime.items.find((item) => item.id === "runtime:source");
				const target = runtime.items.find((item) => item.id === "runtime:target");
				if (source === undefined || target === undefined) {
					return yield* Effect.die(new Error("Expected participants."));
				}
				const command = exactDropCommandFn(source, target);
				const drop = yield* dropItemFx({
					...command,
					source: {
						...command.source,
						revision: "revision:stale",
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
					state: makeState(),
				}),
			),
		);

		expect(result.drop).toMatchObject({
			kind: "reject",
			reason: "stale-source",
			itemId: "runtime:source",
			targetItemId: "runtime:target",
		});
		expect(result.after).toEqual(result.before);
	});
});
