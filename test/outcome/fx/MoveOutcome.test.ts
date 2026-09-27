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
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const locationFn = (x: number, y: number) => ({
	scope: "board" as const,
	space: 0,
	position: {
		x,
		y,
	},
});
const move = {
	type: "move" as const,
	distance: "close" as const,
	rules: [],
};
const tableFn = (
	outcomes: readonly OutcomeSchema.Type[] = [
		move,
	],
) =>
	OutcomeTableSchema.parse({
		set: [
			{
				weight: 1,
				rules: [],
				roll: [
					{
						type: "guaranteed",
						outcome: outcomes,
					},
				],
			},
		],
	});
const runMoveFx = () =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const resolved = yield* resolveOutcomeTableFx({
				ownerItemId: "moving",
				origin: locationFn(1, 1),
				outcome: tableFn(),
			});
			const [applied, next] = yield* applyOutcomeTableFx({
				outcome: resolved,
				runtime,
			});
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
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							target: {
								type: "item",
								itemUid: "target",
							},
							action: "consume",
							effect: "replace",
							result: "result",
						},
						sourceUnits: {
							amount: 3,
						},
					}),
				}),
			),
		);
		const moved = result.transition.runtime.items.find((item) => item.id === "moving")!;
		expect(moved.location).toEqual(locationFn(2, 1));
		expect(moved.remainingUnits).toBe(result.source.remainingUnits);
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
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							target: {
								type: "item",
								itemUid: "target",
							},
							action: "consume",
							effect: "replace",
							result: "result",
						},
					}),
				}),
			),
		);
		expect(result.runtime.items.some((item) => item.id === "moving")).toBe(false);
		expect(result.runtime.items.find((item) => item.id === "prey")?.item.uid).toBe("result");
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

	it("uses a receiver-owned Space merge when the source lands on a portal", () => {
		const config = createMergeTestConfig({
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				target: {
					type: "item",
					itemUid: "result",
				},
				action: "consume",
				effect: "keep",
			},
		});
		config.items.target.merge = [
			{
				action: "space",
				space: 7,
				effect: "keep",
			},
		];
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
		expect(result.runtime.items.find((item) => item.id === "moving")?.location).toEqual({
			...locationFn(1, 1),
			space: 7,
		});
		expect(result.runtime.currentSpace).toBe(0);
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type: "item:merged",
				sourceItemId: "moving",
				targetItemId: "portal",
				action: "space",
				via: "move",
			}),
		);
	});

	it("prefers the mover's explicit merge over receiver-owned transport", () => {
		const config = createMergeTestConfig({
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				target: {
					type: "item",
					itemUid: "target",
				},
				action: "consume",
				effect: "keep",
			},
		});
		config.items.target.merge = [
			{
				action: "space",
				space: 7,
				effect: "keep",
			},
		];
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
			space: 0,
		});
		expect(result.events).toContainEqual(
			expect.objectContaining({
				type: "item:merged",
				action: "consume",
				via: "move",
			}),
		);
	});

	it("leaves the mover intact when a receiver's Previous Space is unavailable", () => {
		const config = createMergeTestConfig({
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				target: {
					type: "item",
					itemUid: "result",
				},
				action: "consume",
				effect: "keep",
			},
		});
		config.items.target.merge = [
			{
				action: "space",
				space: "previous",
				effect: "keep",
			},
		];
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

	it("enters the receiver's template-backed Inventory Space on contact", () => {
		const config = createMergeTestConfig({
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				target: {
					type: "item",
					itemUid: "result",
				},
				action: "consume",
				effect: "keep",
			},
		});
		config.templates = [
			{
				uid: "room",
				title: "Room",
				width: 2,
				height: 1,
				board: [],
			},
		];
		config.items.target.merge = [
			{
				action: "space",
				space: {
					type: "inventory",
					templateUid: "room",
				},
				effect: "keep",
			},
		];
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
		expect(result.runtime.items.find((item) => item.id === "moving")?.location).toEqual({
			...locationFn(1, 0),
			space: 1,
		});
		expect(result.runtime.templateUidBySpace["1"]).toBe("room");
		expect(result.runtime.currentSpace).toBe(0);
	});

	it("can visit a replaced target's different receiver-owned rule in a nested Move", () => {
		const config = createMergeTestConfig({
			board: {
				width: 3,
				height: 3,
			},
			rule: {
				target: {
					type: "item",
					itemUid: "target",
				},
				action: "use",
				effect: "replace",
				result: "result",
				outcome: tableFn(),
			},
		});
		config.items.result.merge = [
			{
				action: "space",
				space: 7,
				effect: "keep",
			},
		];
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
			space: 7,
		});
	});

	it("preserves a Clock owner's state through a Move-initiated use merge", () => {
		const base = createMergeTestConfig({
			board: {
				width: 3,
				height: 3,
			},
			sourceUnits: {
				amount: 2,
			},
			rule: {
				target: {
					type: "item",
					itemUid: "target",
				},
				action: "use",
				effect: "replace",
				result: "result",
			},
		});
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				source: {
					...base.items.source,
					interval: {
						intervalMs: 30000,
						enable: true,
						rules: [],
					},
				},
			},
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
					id: "prey",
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
		const moved = result.transition.runtime.items.find((item) => item.id === "moving");
		expect(moved?.schedule).toEqual(result.source.schedule);
		expect(moved?.remainingUnits).toBe(result.source.remainingUnits);
		expect(result.transition.runtime.items.find((item) => item.id === "prey")?.item.uid).toBe(
			"result",
		);
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: "item:merged",
				sourceItemId: "moving",
				targetItemId: "prey",
				via: "move",
			}),
		);
	});

	it("skips an occupied target whose merge cannot spend its Units", () => {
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
					id: "prey",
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
					config: createMergeTestConfig({
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							target: {
								type: "item",
								itemUid: "target",
							},
							action: "consume",
							effect: "spend",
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
				return yield* Effect.result(runMoveFx());
			}).pipe(
				useGameFx({
					config: createMergeTestConfig({
						board: {
							width: 2,
							height: 1,
						},
						rule: {
							target: {
								type: "item",
								itemUid: "target",
							},
							action: "consume",
							effect: "keep",
							outcome: tableFn([
								{
									type: "item",
									itemUid: "output",
									quantity: {
										min: 2,
										max: 2,
									},
									placement: "drop",
									rules: [],
								},
							]),
						},
					}),
				}),
			),
		);
		expect(result).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "PlacementUnavailableError",
			},
		});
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
				yield* runMoveFx();
				return {
					source,
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config: createMergeTestConfig({
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							target: {
								type: "item",
								itemUid: "target",
							},
							action: "consume",
							effect: "keep",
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
						board: {
							width: 3,
							height: 3,
						},
						rule: {
							target: {
								type: "item",
								itemUid: "target",
							},
							action: "use",
							effect: "keep",
							outcome: tableFn(),
						},
					}),
				}),
			),
		);
		expect(result.events.filter((event) => event.type === "item:merged")).toHaveLength(2);
		expect(result.runtime.items.find((item) => item.id === "moving")?.mergeSequence).toBe(2);
	});
});
