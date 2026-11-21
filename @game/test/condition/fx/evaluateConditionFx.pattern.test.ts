// long-file: 268 lines; one Pattern geometry owner: directional cells, the empty guard and off-Board emptiness on one Board, then both 64-bit row edges; the formatter expands the literal cells.
import { Effect } from "effect";
import { expect, it } from "vitest";
import type { z } from "zod";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";
import { ConditionTestUids as U } from "~test/condition/support/conditionTestConfig";
import { createConditionWorldFx } from "~test/condition/support/createConditionWorldFx";

type Cell = z.input<typeof PatternRuleSchema>["cells"][number];

const ownerId = 2;
const patternFn = (uid: number, cells: Cell[], hint?: string): z.input<typeof ConditionSchema> => ({
	uid,
	title: `Pattern ${uid}`,
	root: {
		type: "pattern",
		cells,
		...(hint === undefined
			? {}
			: {
					hint,
				}),
	},
});
const any = {
	type: "any",
} as const;
const offsets = [
	-1,
	0,
	1,
] as const;
const neighbours: Cell[] = offsets.flatMap((dy) =>
	offsets
		.filter((dx) => dx !== 0 || dy !== 0)
		.map((dx) => ({
			dx,
			dy,
			expect: "empty" as const,
		})),
);

it("matches directional cells and the empty guard after positive cells, with off-Board cells empty", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const world = yield* createConditionWorldFx({
					conditions: [
						patternFn(
							410,
							[
								{
									dx: 1,
									dy: 0,
									expect: {
										type: "item",
										itemUid: U.stock,
									},
								},
								{
									dx: -1,
									dy: 0,
									expect: any,
								},
								{
									dx: 1,
									dy: 1,
									expect: "empty",
								},
							],
							"Arrange the workshop.",
						),
						patternFn(411, neighbours),
						patternFn(412, [
							{
								dx: 1,
								dy: 0,
								expect: any,
							},
						]),
					],
					spaces: [
						{
							id: 1,
							def: U.home,
						},
					],
					items: [
						{
							id: ownerId,
							itemUid: U.owner,
							space: 1,
							x: 2,
							y: 2,
						},
						{
							id: 3,
							itemUid: U.stock,
							space: 1,
							x: 3,
							y: 2,
						},
						{
							id: 4,
							itemUid: U.owner,
							space: 1,
							x: 1,
							y: 2,
						},
						{
							id: 5,
							itemUid: U.stock,
							space: 1,
							x: 8,
							y: 8,
						},
					],
				});
				const relocateFn = (itemId: number, x: number, y: number) =>
					world.arrangeFn({
						op: "studio.relocateItem",
						payload: {
							itemId,
							location: {
								space: 1,
								position: {
									x,
									y,
								},
							},
						},
					});
				const removeFn = (itemId: number) =>
					world.arrangeFn({
						op: "cheat.removeItem",
						payload: {
							origin: {
								kind: "tool",
							},
							item: {
								itemId,
								revision: world
									.readCheckpointFn()
									.state.items.find(({ id }) => id === itemId)?.revision,
							},
						},
					});
				expect(world.enabledFn(ownerId)).toEqual({
					410: true,
					411: false,
					412: true,
				});
				// Positive cells still match; only the occupied empty guard rejects the Pattern.
				relocateFn(5, 3, 3);
				expect(world.statusFn(ownerId)[410]).toEqual({
					enabled: false,
					ruleBlockers: [
						{
							type: "availability-unmet",
							conditionUid: 410,
							ruleIndex: 0,
							hasHint: true,
						},
					],
				});
				removeFn(5);
				// The same Item in another direction must not satisfy the right-hand cell.
				relocateFn(3, 2, 1);
				expect(world.enabledFn(ownerId)[410]).toBe(false);
				relocateFn(3, 3, 2);
				expect(world.enabledFn(ownerId)[410]).toBe(true);
				removeFn(3);
				removeFn(4);
				expect(world.enabledFn(ownerId)).toMatchObject({
					411: true,
					412: false,
				});
				// Off-Board cells at the corner count as empty, never as occupied.
				relocateFn(ownerId, 0, 0);
				expect(world.enabledFn(ownerId)).toMatchObject({
					411: true,
					412: false,
				});
			}),
		),
	);
});

it.each([
	[
		0,
		1,
	],
	[
		63,
		-1,
	],
] as const)(
	"reads 64-bit Board rows at column %i for occupancy and typed Patterns",
	async (edge, inward) => {
		const cellsFn = (toward: Cell["expect"]): Cell[] => [
			{
				dx: inward,
				dy: 0,
				expect: toward,
			},
			{
				dx: -inward,
				dy: 0,
				expect: "empty",
			},
			{
				dx: 0,
				dy: -inward,
				expect: "empty",
			},
		];
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const world = yield* createConditionWorldFx({
						conditions: [
							patternFn(413, cellsFn(any)),
							patternFn(
								414,
								cellsFn({
									type: "item",
									itemUid: U.owner,
								}),
							),
						],
						spaces: [
							{
								id: 1,
								def: U.home,
							},
							{
								id: 4,
								def: U.wide,
							},
						],
						items: [
							{
								id: ownerId,
								itemUid: U.owner,
								space: 4,
								x: edge,
								y: edge,
							},
							{
								id: 3,
								itemUid: U.owner,
								space: 4,
								x: edge + inward,
								y: edge,
							},
						],
					});
					expect(world.enabledFn(ownerId)).toEqual({
						413: true,
						414: true,
					});
				}),
			),
		);
	},
);
