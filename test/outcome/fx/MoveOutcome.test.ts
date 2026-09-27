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
	outcomes = [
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
				type: "item:merged",
				sourceItemId: "moving",
				targetItemId: "prey",
				via: "move",
			}),
		);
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
