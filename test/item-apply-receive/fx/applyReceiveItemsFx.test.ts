import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import {
	createInteractionTestConfig,
	guaranteedInteractionOutput,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";

const makeState = ({
	sourceLocation = {
		scope: "board" as const,
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	},
	targetLocation = {
		scope: "board" as const,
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
		jobQueue: [],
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
		const { event } = yield* applyReceiveItemsFx({
			sourceItemId: source.id,
			sourceRevision: source.revision,
			targetItemId: target.id,
			targetRevision: target.revision,
		});
		const after = yield* readRuntimeFx();
		const transition = yield* (yield* CommittedTransitionsFx).read;
		return {
			after,
			before,
			event,
			transition,
		};
	});

describe("applyReceiveItemsFx", () => {
	it("skips a revisited Move contact while the admitted manual interaction tail still settles", () => {
		const sourceLocation = {
			scope: "board" as const,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 1,
				y: 1,
			},
		};
		const state = makeState({
			sourceLocation,
			targetLocation: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 2,
					y: 1,
				},
			},
		});
		const blockers = [
			[
				0,
				0,
			],
			[
				1,
				0,
			],
			[
				2,
				0,
			],
			[
				0,
				1,
			],
			[
				0,
				2,
			],
			[
				1,
				2,
			],
			[
				2,
				2,
			],
		] as const;
		const result = Effect.runSync(
			runInteractionFx().pipe(
				useGameFx({
					config: createInteractionTestConfig({
						lines: [
							{
								uid: "interaction-line:dac2ad9b42c12522c5ab29ea:dragged",
								title: "dragged Apply/Receive",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: OutcomeTableSchema.parse({
									type: "roll-set",
									sets: {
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
																type: "move",
																...constantOutcomeConditions,
															},
														],
													},
												],
											},
										],
									}.sets.map((set) => ({
										...set,
										roll: [
											...set.roll,
											{
												chance: 1,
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
								}),
							},
						],
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							uid: "interaction:dac2ad9b42c12522c5ab29ea",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "interaction-line:dac2ad9b42c12522c5ab29ea:dragged",
									weight: 1,
								},
							],
						},
					}),
					state: {
						...state,
						items: [
							...state.items,
							...blockers.map(([x, y]) => ({
								id: `blocker:${x}:${y}`,
								itemUid: "blocker",
								location: {
									scope: "board" as const,
									space: readSpaceInstanceIdFn({
										spaceUid: "home",
									}),
									position: {
										x,
										y,
									},
								},
							})),
						],
					},
				}),
			),
		);
		expect(
			result.after.items.find((item) => item.id === "runtime:source")?.interactionSequence,
		).toBe(1);
		expect(
			result.transition.events.filter((event) => event.type === "item:interacted"),
		).toHaveLength(1);
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: "item:interacted",
				sourceItemId: "runtime:source",
				targetItemId: "runtime:target",
			}),
		);
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: "item:placed",
				itemId: "runtime:source",
				location: sourceLocation,
			}),
		);
	});

	it("reuses the tool's own cell when a use drop has no closer free cell on a full board", () => {
		const result = Effect.runSync(
			runInteractionFx().pipe(
				useGameFx({
					config: createInteractionTestConfig({
						lines: [
							{
								uid: "interaction-line:6beca7a7b4476860b4d03b3b:dragged",
								title: "dragged Apply/Receive",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											weight: 1,
											enable: "condition:always",
											disable: "condition:never",
											roll: [
												{
													chance: 1,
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
										},
									],
								},
							},
						],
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
							dragged: [
								{
									lineUid: "interaction-line:6beca7a7b4476860b4d03b3b:dragged",
									weight: 1,
								},
							],
						},
					}),
					state: makeState(),
				}),
			),
		);
		const sourceBefore = result.before.items.find((item) => item.id === "runtime:source");
		const sourceAfter = result.after.items.find((item) => item.id === "runtime:source");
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

	it("publishes ordinary removal and spawn facts for explicit Remove plus Item Drop", () => {
		const result = Effect.runSync(
			runInteractionFx().pipe(
				useGameFx({
					config: createInteractionTestConfig({
						lines: [
							{
								uid: "interaction-line:2613b79e1b72d04c76f61410:target",
								title: "target Apply/Receive",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: OutcomeTableSchema.parse({
									type: "roll-set",
									sets: guaranteedInteractionOutput().sets.map((set) => ({
										...set,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "remove",
														enable: "condition:always",
														disable: "condition:never",
													},
												],
											},
											...readOutcomeRollsFn(set),
										],
									})),
								}),
							},
							{
								uid: "interaction-line:2613b79e1b72d04c76f61410:dragged",
								title: "dragged Apply/Receive",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											weight: 1,
											enable: "condition:always",
											disable: "condition:never",
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "remove",
															enable: "condition:always",
															disable: "condition:never",
														},
													],
												},
											],
										},
									],
								},
							},
						],
						rule: {
							uid: "interaction:2613b79e1b72d04c76f61410",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "interaction-line:2613b79e1b72d04c76f61410:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "interaction-line:2613b79e1b72d04c76f61410:target",
									weight: 1,
								},
							],
						},
					}),
					state: makeState(),
				}),
			),
		);

		expect(
			result.transition.events.some(
				(event) => event.type === GameEventEnumSchema.enum.ItemDisappeared,
			),
		).toBe(true);
		expect(
			result.transition.events.some(
				(event) => event.type === GameEventEnumSchema.enum.ItemSpawned,
			),
		).toBe(true);
	});

	it("lets first Apply Any shadow later Apply and Receive without synthesizing the reverse direction", () => {
		const config = createInteractionTestConfig({
			lines: [
				{
					uid: "interaction-line:f6b0b7ee3ce8cfa29a1987f3:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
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
							},
						],
					},
				},
				{
					uid: "interaction-line:f76292976ab463d098d32fb4:target",
					title: "target Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "replace",
												itemUid: "result",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
				},
				{
					uid: "interaction-line:f76292976ab463d098d32fb4:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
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
							},
						],
					},
				},
			],
			rule: [
				{
					uid: "interaction:f6b0b7ee3ce8cfa29a1987f3",
					on: "apply" as const,
					selector: {
						type: "any",
					},
					dragged: [
						{
							lineUid: "interaction-line:f6b0b7ee3ce8cfa29a1987f3:dragged",
							weight: 1,
						},
					],
				},
				{
					uid: "interaction:f76292976ab463d098d32fb4",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "target",
					},
					dragged: [
						{
							lineUid: "interaction-line:f76292976ab463d098d32fb4:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:f76292976ab463d098d32fb4:target",
							weight: 1,
						},
					],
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
				const reverse = yield* Effect.result(
					applyReceiveItemsFx({
						sourceItemId: reverseSource.id,
						sourceRevision: reverseSource.revision,
						targetItemId: reverseTarget.id,
						targetRevision: reverseTarget.revision,
					}),
				);
				return {
					forward,
					reverse,
				};
			}).pipe(
				useGameFx({
					config,
					state: makeState(),
				}),
			),
		);

		expect(result.forward.event.interactionUid).toBe(config.items.source.interactions?.[0].uid);
		expect(
			result.forward.after.items.find((item) => item.id === "runtime:target")?.item.uid,
		).toBe("target");
		expect(Result.isFailure(result.reverse)).toBe(true);
		if (Result.isFailure(result.reverse)) {
			expect(result.reverse.failure).toMatchObject({
				_tag: "InteractionRuleNotFoundError",
				sourceItemId: "runtime:target",
				targetItemId: "runtime:source",
			});
		}
	});

	it("rejects same identity and stale source or target revisions without changing runtime", () => {
		const config = createInteractionTestConfig({
			lines: [
				{
					uid: "interaction-line:51335f50d0255b2bc1c7294f:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
				},
			],
			rule: {
				uid: "interaction:51335f50d0255b2bc1c7294f",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: "target",
				},
				dragged: [
					{
						lineUid: "interaction-line:51335f50d0255b2bc1c7294f:dragged",
						weight: 1,
					},
				],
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
				const same = yield* Effect.result(
					applyReceiveItemsFx({
						sourceItemId: source.id,
						sourceRevision: source.revision,
						targetItemId: source.id,
						targetRevision: source.revision,
					}),
				);
				const staleSource = yield* Effect.result(
					applyReceiveItemsFx({
						sourceItemId: source.id,
						sourceRevision: "revision:stale",
						targetItemId: target.id,
						targetRevision: target.revision,
					}),
				);
				const staleTarget = yield* Effect.result(
					applyReceiveItemsFx({
						sourceItemId: source.id,
						sourceRevision: source.revision,
						targetItemId: target.id,
						targetRevision: "revision:stale",
					}),
				);
				return {
					after: yield* readRuntimeFx(),
					before: runtime,
					same,
					staleSource,
					staleTarget,
				};
			}).pipe(
				useGameFx({
					config,
					state: makeState(),
				}),
			),
		);

		expect(Result.isFailure(result.same)).toBe(true);
		if (Result.isFailure(result.same))
			expect(result.same.failure._tag).toBe("InteractionSameItemError");
		expect(Result.isFailure(result.staleSource)).toBe(true);
		if (Result.isFailure(result.staleSource))
			expect(result.staleSource.failure._tag).toBe("RevisionConflictError");
		expect(Result.isFailure(result.staleTarget)).toBe(true);
		if (Result.isFailure(result.staleTarget))
			expect(result.staleTarget.failure._tag).toBe("RevisionConflictError");
		expect(result.after).toEqual(result.before);
	});
});
