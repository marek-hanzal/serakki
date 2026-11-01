import { constantConditions } from "~test/condition/support/constantConditions";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createMergeTestConfig } from "~test/item-merge/support/createMergeTestConfig";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

const locationFn = (x: number, y: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y,
	},
});
const move = {
	type: "move" as const,
	distance: "close" as const,
	...constantOutcomeConditions,
};
const tableFn = (
	outcomes: readonly OutcomeSchema.Type[] = [
		move,
	],
) =>
	OutcomeTableSchema.parse([
		{
			weight: 1,
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: outcomes,
				},
			],
		},
	]);
const runMoveFx = () =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const resolved = yield* resolveOutcomeTableFx({
				definitions: {
					uid: "moving",
					...constantConditions,
				},
				ownerItemId: "moving",
				origin: locationFn(1, 1),
				outcome: tableFn(),
			});
			const applied = yield* applyOutcomeTableFx({
				outcome: resolved,
				runtime,
			});
			if (applied.type === "block") return yield* applied.error;
			const next = applied.runtime;
			return [
				applied,
				next,
				[
					{
						type: "outcome:applied" as const,
						originItemId: "moving",
						effects: applied.effects,
					},
				],
			] as const;
		}),
	);
const surroundFx = (free: readonly string[]) =>
	Effect.forEach(
		[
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
				2,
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
		] as const,
		([x, y]) =>
			free.includes(`${x},${y}`)
				? Effect.succeed(undefined)
				: spawnItemFx({
						id: `blocker:${x}:${y}`,
						itemUid: "blocker",
						location: locationFn(x, y),
					}),
	);

describe("Move outcome", () => {
	it("moves the same runtime identity to the only legal close cell", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* runMoveFx();
				return {
					source,
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config: createMergeTestConfig({
						lines: [
							{
								uid: "merge-line:ff0dd005b78f3c92d0812611:target",
								title: "target Merge",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: [
									{
										weight: 1,
										enable: "condition:always",
										disable: "condition:never",
										roll: [
											{
												type: "guaranteed",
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
							{
								uid: "merge-line:ff0dd005b78f3c92d0812611:dragged",
								title: "dragged Merge",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: [
									{
										weight: 1,
										enable: "condition:always",
										disable: "condition:never",
										roll: [
											{
												type: "guaranteed",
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
						],
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							uid: "merge:ff0dd005b78f3c92d0812611",
							on: "dragged" as const,
							first: "dragged",
							target: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "merge-line:ff0dd005b78f3c92d0812611:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "merge-line:ff0dd005b78f3c92d0812611:target",
									weight: 1,
								},
							],
						},
					}),
				}),
			),
		);
		const moved = result.transition.runtime.items.find((item) => item.id === "moving")!;
		expect(moved.location).toEqual(locationFn(2, 1));
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: "item:moved",
				itemId: "moving",
				previousLocation: locationFn(1, 1),
				location: locationFn(2, 1),
			}),
		);
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: "item:placed",
				itemId: "moving",
				previousLocation: locationFn(1, 1),
				location: locationFn(2, 1),
			}),
		);
	});

	it("merges with an eligible occupied cell through the standard directional merge", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* spawnItemFx({
					id: "prey",
					itemUid: "target",
					location: locationFn(2, 1),
				});
				yield* runMoveFx();
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config: createMergeTestConfig({
						lines: [
							{
								uid: "merge-line:771412ce39e58419fcf6ad0a:target",
								title: "target Merge",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: [
									{
										weight: 1,
										enable: "condition:always",
										disable: "condition:never",
										roll: [
											{
												type: "guaranteed",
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
							{
								uid: "merge-line:771412ce39e58419fcf6ad0a:dragged",
								title: "dragged Merge",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: [
									{
										weight: 1,
										enable: "condition:always",
										disable: "condition:never",
										roll: [
											{
												type: "guaranteed",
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
						],
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							uid: "merge:771412ce39e58419fcf6ad0a",
							on: "dragged" as const,
							first: "dragged",
							target: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "merge-line:771412ce39e58419fcf6ad0a:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "merge-line:771412ce39e58419fcf6ad0a:target",
									weight: 1,
								},
							],
						},
					}),
				}),
			),
		);
		expect(result.runtime.items.some((item) => item.id === "moving")).toBe(false);
		expect(result.runtime.items.some((item) => item.id === "prey")).toBe(false);
		expect(result.runtime.items.find((item) => item.item.uid === "result")?.location).toEqual(
			locationFn(2, 1),
		);
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type: "item:moved",
				itemId: "moving",
				previousLocation: locationFn(1, 1),
				location: locationFn(2, 1),
			}),
		);
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type: "item:merged",
				sourceItemId: "moving",
				targetItemId: "prey",
				via: "move",
			}),
		);
	});

	it("prefers the mover's explicit merge over receiver-owned transport", () => {
		const config = createMergeTestConfig({
			lines: [
				{
					uid: "merge-line:de3fb8add23d88cff104fa32:dragged",
					title: "dragged Merge",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: [
						{
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									type: "guaranteed",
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
			],
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				uid: "merge:de3fb8add23d88cff104fa32",
				on: "dragged" as const,
				first: "dragged",
				target: {
					type: "item",
					itemUid: "target",
				},
				dragged: [
					{
						lineUid: "merge-line:de3fb8add23d88cff104fa32:dragged",
						weight: 1,
					},
				],
			},
		});
		config.items.target.merge = [
			{
				uid: "merge:defcdce9298144b18cd91ec3",
				on: "received" as const,
				first: "dragged",
				dragged: [
					{
						lineUid: "merge-line:defcdce9298144b18cd91ec3:dragged",
						weight: 1,
					},
				],
			},
		];
		config.items.target.lines.push({
			uid: "merge-line:defcdce9298144b18cd91ec3:dragged",
			title: "dragged Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "item",
									subject: "self",
									placement: "drop",
									destination: {
										type: "space",
										spaceUid: "room-7",
									},
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* spawnItemFx({
					id: "portal",
					itemUid: "target",
					location: locationFn(2, 1),
				});
				yield* runMoveFx();
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.runtime.items.some((item) => item.id === "moving")).toBe(false);
		expect(result.runtime.items.find((item) => item.id === "portal")?.location).toMatchObject({
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		});
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type: "item:merged",
				on: "dragged",
				via: "move",
			}),
		);
	});

	it("leaves the mover intact when a receiver's Previous Space is unavailable", () => {
		const config = createMergeTestConfig({
			lines: [
				{
					uid: "merge-line:7c6f06e3bf99e2602fbf50fa:dragged",
					title: "dragged Merge",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: [
						{
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									type: "guaranteed",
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
			],
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				uid: "merge:7c6f06e3bf99e2602fbf50fa",
				on: "dragged" as const,
				first: "dragged",
				target: {
					type: "item",
					itemUid: "result",
				},
				dragged: [
					{
						lineUid: "merge-line:7c6f06e3bf99e2602fbf50fa:dragged",
						weight: 1,
					},
				],
			},
		});
		config.items.target.merge = [
			{
				uid: "merge:c2f29fe0e388e213c7502662",
				on: "received" as const,
				first: "dragged",
				dragged: [
					{
						lineUid: "merge-line:c2f29fe0e388e213c7502662:dragged",
						weight: 1,
					},
				],
			},
		];
		config.items.target.lines.push({
			uid: "merge-line:c2f29fe0e388e213c7502662:dragged",
			title: "dragged Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "item",
									subject: "self",
									placement: "drop",
									destination: "previous",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* spawnItemFx({
					id: "portal",
					itemUid: "target",
					location: locationFn(2, 1),
				});
				yield* runMoveFx();
				return {
					source,
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.transition.runtime.items.find((item) => item.id === "moving")).toBe(
			result.source,
		);
		expect(result.transition.events).toEqual([]);
	});

	it("can visit a replaced target's different receiver-owned rule in a nested Move", () => {
		const config = createMergeTestConfig({
			lines: [
				{
					uid: "merge-line:dab0fe8e7bf15bc96abf85dd:target",
					title: "target Merge",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: [
						{
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									type: "guaranteed",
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
				{
					uid: "merge-line:dab0fe8e7bf15bc96abf85dd:dragged",
					title: "dragged Merge",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: OutcomeTableSchema.parse(
						tableFn().map((set) => ({
							...set,
							roll: [
								...set.roll,
							],
						})),
					),
				},
			],
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				uid: "merge:dab0fe8e7bf15bc96abf85dd",
				on: "dragged" as const,
				first: "target",
				target: {
					type: "item",
					itemUid: "target",
				},
				dragged: [
					{
						lineUid: "merge-line:dab0fe8e7bf15bc96abf85dd:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "merge-line:dab0fe8e7bf15bc96abf85dd:target",
						weight: 1,
					},
				],
			},
		});
		config.items.result.merge = [
			{
				uid: "merge:f0d742404f098741c987776b",
				on: "received" as const,
				first: "dragged",
				dragged: [
					{
						lineUid: "merge-line:f0d742404f098741c987776b:dragged",
						weight: 1,
					},
				],
			},
		];
		config.items.result.lines.push({
			uid: "merge-line:f0d742404f098741c987776b:dragged",
			title: "dragged Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "item",
									subject: "self",
									placement: "drop",
									destination: {
										type: "space",
										spaceUid: "room-7",
									},
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
				]);
				yield* spawnItemFx({
					id: "portal",
					itemUid: "target",
					location: locationFn(2, 1),
				});
				yield* runMoveFx();
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.events.filter((event) => event.type === "item:merged")).toHaveLength(2);
		expect(result.runtime.items.find((item) => item.id === "moving")?.location).toEqual({
			...locationFn(1, 1),
			space: readSpaceInstanceIdFn({
				spaceUid: "room-7",
			}),
		});
	});

	it("keeps a selected merge's authored placement failure transactional", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(0, 0),
				});
				yield* spawnItemFx({
					id: "prey",
					itemUid: "target",
					location: locationFn(1, 0),
				});
				const transitions = yield* CommittedTransitionsFx;
				const before = yield* transitions.read;
				const attempt = yield* Effect.result(runMoveFx());
				return {
					attempt,
					before,
					after: yield* transitions.read,
				};
			}).pipe(
				useGameFx({
					config: createMergeTestConfig({
						lines: [
							{
								uid: "merge-line:d411c50ad94ff03290516df8:target",
								title: "target Merge",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: tableFn([
									{
										subject: "item" as const,
										type: "item",
										itemUid: "output",
										quantity: {
											min: 2,
											max: 2,
										},
										placement: "drop",
										...constantOutcomeConditions,
									},
								]),
							},
							{
								uid: "merge-line:d411c50ad94ff03290516df8:dragged",
								title: "dragged Merge",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: [
									{
										weight: 1,
										enable: "condition:always",
										disable: "condition:never",
										roll: [
											{
												type: "guaranteed",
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
						],
						board: {
							width: 2,
							height: 1,
						},
						rule: {
							uid: "merge:d411c50ad94ff03290516df8",
							on: "dragged" as const,
							first: "dragged",
							target: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "merge-line:d411c50ad94ff03290516df8:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "merge-line:d411c50ad94ff03290516df8:target",
									weight: 1,
								},
							],
						},
					}),
				}),
			),
		);
		expect(result.attempt).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "PlacementUnavailableError",
			},
		});
		expect(result.after).toBe(result.before);
	});

	it("leaves the item in place when no empty or mergeable cell exists", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([]);
				const applied = yield* runMoveFx();
				expect(applied.type).toBe("noop");
				expect(applied.effects).toEqual([]);
				return {
					source,
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config: createMergeTestConfig({
						lines: [
							{
								uid: "merge-line:3e5259138379966f51bca538:dragged",
								title: "dragged Merge",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: [
									{
										weight: 1,
										enable: "condition:always",
										disable: "condition:never",
										roll: [
											{
												type: "guaranteed",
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
						],
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							uid: "merge:3e5259138379966f51bca538",
							on: "dragged" as const,
							first: "dragged",
							target: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "merge-line:3e5259138379966f51bca538:dragged",
									weight: 1,
								},
							],
						},
					}),
				}),
			),
		);
		expect(result.transition.runtime.items.find((item) => item.id === "moving")).toBe(
			result.source,
		);
		expect(result.transition.events).toEqual([]);
	});

	it("advances the cursor for distinct nested use merges without reentering either pair", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "moving",
					itemUid: "source",
					location: locationFn(1, 1),
				});
				yield* surroundFx([
					"2,1",
					"1,2",
				]);
				yield* spawnItemFx({
					id: "target-live",
					itemUid: "target",
					location: locationFn(2, 1),
				});
				yield* spawnItemFx({
					id: "target-nested",
					itemUid: "target",
					location: locationFn(1, 2),
				});
				yield* runMoveFx();
				return yield* (yield* CommittedTransitionsFx).read;
			}).pipe(
				useGameFx({
					config: createMergeTestConfig({
						lines: [
							{
								uid: "merge-line:5c85757919787e1ac31f58a2:dragged",
								title: "dragged Merge",
								enable: "condition:always",
								disable: "condition:never",
								input: [],
								outcome: OutcomeTableSchema.parse(
									tableFn().map((set) => ({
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
							width: 3,
							height: 3,
						},
						rule: {
							uid: "merge:5c85757919787e1ac31f58a2",
							on: "dragged" as const,
							first: "target",
							target: {
								type: "item",
								itemUid: "target",
							},
							dragged: [
								{
									lineUid: "merge-line:5c85757919787e1ac31f58a2:dragged",
									weight: 1,
								},
							],
						},
					}),
				}),
			),
		);
		expect(result.events.filter((event) => event.type === "item:merged")).toHaveLength(2);
		expect(result.runtime.items.find((item) => item.id === "moving")?.mergeSequence).toBe(2);
	});
});
