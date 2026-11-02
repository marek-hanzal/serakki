import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { ownerDefinition } from "~test/item-query/fx/queryFx.snapshot.test/fixture";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { itemFn, inputFn } from "~test/item-query/fx/queryFx.snapshot.test/fixture";
import {
	boardAtFn,
	cells,
	home,
	away,
	origin,
	readPatternFx,
	world,
} from "./evaluateConditionFx.pattern.test/fixture";

// Directional puzzles must observe exact Board cells, never a nearby physical/held identity or a later context draft.
it("requires every configured cell in the pinned Board and keeps empty guards after positive matches", () => {
	const prepared = Effect.runSync(createItemQueryCandidatesFx(world));
	Effect.runSync(
		Effect.gen(function* () {
			expect(yield* readPatternFx()).toMatchObject({
				active: true,
				hint: "Aligned",
			});
			const duplicateCell = {
				...world,
				items: [
					itemFn("wrong-first", boardAtFn(3, 2), ownerDefinition),
					...world.items,
				],
			};
			const duplicatePreparation = yield* createItemQueryCandidatesFx(duplicateCell);
			const duplicateResult = yield* readPatternFx({
				runtime: duplicateCell,
			}).pipe(Effect.provideService(ItemQueryCandidatesFx, duplicatePreparation));
			expect(duplicateResult.active).toBe(true);
			const withoutRight = {
				...world,
				items: world.items.filter(({ id }) => id !== "right"),
			};
			expect(
				(yield* readPatternFx({
					runtime: withoutRight,
				})).active,
			).toBe(false);
			const anyNeighbor = [
				{
					dx: 1,
					dy: 0,
					expect: {
						type: "any" as const,
					},
				},
			];
			expect(
				(yield* readPatternFx({
					expected: anyNeighbor,
				})).active,
			).toBe(true);
			expect(
				(yield* readPatternFx({
					expected: anyNeighbor,
					runtime: withoutRight,
				})).active,
			).toBe(false);
			const right = world.items.find(({ id }) => id === "right");
			if (right === undefined) throw new Error("Missing Pattern witness");
			const movedToOtherSpace = {
				...withoutRight,
				items: [
					...withoutRight.items,
					{
						...right,
						location: boardAtFn(3, 2, away),
					},
				],
			};
			expect(
				(yield* readPatternFx({
					runtime: movedToOtherSpace,
				})).active,
			).toBe(false);
			const wrongDirection = {
				...withoutRight,
				items: [
					...withoutRight.items,
					{
						...right,
						location: boardAtFn(2, 1),
					},
				],
			};
			expect(
				(yield* readPatternFx({
					runtime: wrongDirection,
				})).active,
			).toBe(false);
			const hidden = {
				...withoutRight,
				items: [
					...withoutRight.items,
					{
						...right,
						location: inputFn("holder"),
					},
				],
			};
			expect(
				(yield* readPatternFx({
					runtime: hidden,
				})).active,
			).toBe(false);
			const filledLast = {
				...world,
				items: [
					...world.items,
					itemFn("late-blocker", boardAtFn(3, 3)),
				],
			};
			for (const preparation of [
				prepared,
				yield* createItemQueryCandidatesFx(filledLast),
			]) {
				expect(
					yield* readPatternFx({
						runtime: filledLast,
					}).pipe(Effect.provideService(ItemQueryCandidatesFx, preparation)),
				).toMatchObject({
					active: false,
					hint: "Not aligned",
				});
			}
			const leftItem = [
				{
					dx: -1,
					dy: 0,
					expect: cells[0]!.expect,
				},
			];
			expect(
				(yield* readPatternFx({
					expected: leftItem,
				})).active,
			).toBe(false);
			expect(
				(yield* readPatternFx({
					expected: [
						{
							dx: -1,
							dy: 0,
							expect: "occupied",
						},
					],
				})).active,
			).toBe(true);
			const delivery = {
				...world,
				items: [
					...world.items,
					itemFn("flying", {
						scope: "delivery",
						phase: "returning",
						generation: 0,
						origin: boardAtFn(3, 3),
						returnFrom: boardAtFn(4, 4),
						remainingDurationMs: 100,
					}),
				],
			};
			for (const preparation of [
				prepared,
				yield* createItemQueryCandidatesFx(delivery),
			]) {
				const result = yield* readPatternFx({
					runtime: delivery,
				}).pipe(Effect.provideService(ItemQueryCandidatesFx, preparation));
				expect(result.active).toBe(true);
			}
			const context = {
				...filledLast,
				items: filledLast.items.filter(({ id }) => id !== "right"),
				spaceUidByInstance: {
					...world.spaceUidByInstance,
					[home]: "masked",
				},
			};
			expect(
				(yield* readPatternFx({
					contextRuntime: context,
				})).active,
			).toBe(true);
			expect(
				(yield* readPatternFx({
					runtime: context,
					expected: cells,
				})).active,
			).toBe(false);
			expect(
				(yield* readPatternFx({
					contextRuntime: context,
					expected: [
						{
							dx: 1,
							dy: 0,
							expect: "empty",
						},
					],
				})).active,
			).toBe(false);
			expect(
				(yield* readPatternFx({
					runtime: context,
					expected: [
						{
							dx: 1,
							dy: 0,
							expect: "empty",
						},
					],
				})).active,
			).toBe(true);
			const solitary = {
				...world,
				items: [
					world.items[0]!,
				],
			};
			const allEmpty = Array.from(
				{
					length: 9,
				},
				(_, i) => ({
					dx: (i % 3) - 1,
					dy: Math.floor(i / 3) - 1,
					expect: "empty" as const,
				}),
			).filter(({ dx, dy }) => dx !== 0 || dy !== 0);
			expect(
				(yield* readPatternFx({
					runtime: solitary,
					expected: allEmpty,
				})).active,
			).toBe(true);
			expect(
				(yield* readPatternFx({
					runtime: {
						...solitary,
						spaceUidByInstance: context.spaceUidByInstance,
					},
					expected: allEmpty,
				})).active,
			).toBe(true);
			expect(
				(yield* readPatternFx({
					runtime: {
						...solitary,
						items: [
							itemFn("corner", boardAtFn(0, 0)),
						],
					},
					at: boardAtFn(0, 0),
					expected: allEmpty,
				})).active,
			).toBe(true);
			expect(
				(yield* readPatternFx({
					runtime: solitary,
					at: boardAtFn(0, 0),
					expected: [
						{
							dx: -1,
							dy: 0,
							expect: "occupied",
						},
					],
				})).active,
			).toBe(false);
			expect(
				yield* readPatternFx({
					at: {
						...origin,
						position: {
							x: -1,
							y: 2,
						},
					},
				}).pipe(
					Effect.catchTag("ConditionEvaluationError", ({ reason }) =>
						Effect.succeed(reason),
					),
				),
			).toBe("invalid-origin");
		}).pipe(Effect.provideService(ItemQueryCandidatesFx, prepared)),
	);
});
