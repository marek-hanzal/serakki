// long-file: 351 lines; one Range population owner over one restored Board and Inventory: count bounds, negated Ranges inside a group and reach rings; the formatter expands the literal tables.
import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import type { z } from "zod";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { ConditionTestUids as U } from "~test/condition/support/conditionTestConfig";
import { createConditionWorldFx } from "~test/condition/support/createConditionWorldFx";

const ownerId = 3;
const rangeFn = (
	uid: number,
	selector: SelectorSchema.Type,
	distance: z.infer<typeof ConditionQuerySchema>["distance"],
	bounds: {
		readonly min?: number;
		readonly max?: number;
	},
): z.input<typeof ConditionSchema> => ({
	uid,
	title: `Range ${uid}`,
	root: {
		type: "range",
		query: {
			selector,
			distance,
		},
		...bounds,
	},
});
/** The owner at (2,2) on the home Board owns an Inventory holding one stock Item. */
const readEnabledFn = (
	conditions: z.input<typeof ConditionSchema>[],
	boardItems: readonly Pick<
		createConditionWorldFx.Props["items"][number],
		"itemUid" | "x" | "y"
	>[],
) =>
	Effect.gen(function* () {
		const world = yield* createConditionWorldFx({
			conditions,
			spaces: [
				{
					id: 1,
					def: U.home,
				},
				{
					id: 2,
					def: U.room,
					ownerId,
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
					id: 4,
					itemUid: U.stock,
					space: 2,
					x: 0,
					y: 0,
				},
				...boardItems.map((item, index) => ({
					...item,
					id: 5 + index,
					space: 1,
				})),
			],
		});
		return Object.values(world.enabledFn(ownerId));
	});

it.effect.each([
	[
		0,
		[
			true,
			true,
			false,
			true,
			false,
			false,
			false,
		],
	],
	[
		1,
		[
			false,
			true,
			false,
			true,
			false,
			true,
			true,
		],
	],
	[
		2,
		[
			false,
			true,
			true,
			true,
			true,
			true,
			true,
		],
	],
	[
		3,
		[
			false,
			true,
			true,
			false,
			false,
			true,
			true,
		],
	],
] as const)(
	"keeps inclusive and one-sided Range bounds exact with %i matches",
	([count, expected]) =>
		Effect.gen(function* () {
			const bounds = [
				{
					max: 0,
				},
				{
					min: 0,
				},
				{
					min: 2,
				},
				{
					max: 2,
				},
				{
					min: 2,
					max: 2,
				},
				{
					min: 1,
					max: 3,
				},
				{
					min: 1,
				},
			];
			expect(
				yield* readEnabledFn(
					bounds.map((bound, index) =>
						rangeFn(
							400 + index,
							{
								type: "item",
								itemUid: U.stock,
							},
							"any",
							bound,
						),
					),
					[
						4,
						5,
						6,
					]
						.slice(0, count)
						.map((x) => ({
							itemUid: U.stock,
							x,
							y: 2,
						})),
				),
			).toEqual(expected);
		}),
);

it.effect("resolves positive and negated Ranges inside one AND group", () =>
	Effect.gen(function* () {
		const ownerPresent = {
			type: "range",
			min: 1,
			query: {
				selector: {
					type: "item",
					itemUid: U.owner,
				},
				distance: "self",
			},
		} as const;
		const conditions = [
			500,
			502,
		].map((uid) => ({
			uid,
			title: `Gate ${uid}`,
			root: {
				type: "group" as const,
				uid: uid + 1,
				title: `Gate ${uid}`,
				operator: "and" as const,
				not: false,
				children: [
					ownerPresent,
					uid === 500
						? {
								type: "range" as const,
								min: 1,
								not: true,
								query: {
									selector: {
										type: "item" as const,
										itemUid: U.stock,
									},
									distance: "close" as const,
								},
							}
						: {
								...ownerPresent,
								not: true,
							},
				],
			},
		}));
		expect(yield* readEnabledFn(conditions, [])).toEqual([
			true,
			false,
		]);
		expect(
			yield* readEnabledFn(conditions, [
				{
					itemUid: U.stock,
					x: 3,
					y: 2,
				},
			]),
		).toEqual([
			false,
			false,
		]);
	}),
);

it.effect(
	"counts exact Chebyshev reach rings without Self or other Boards except across Spaces",
	() =>
		Effect.gen(function* () {
			const any = {
				type: "any",
			} as const;
			const reach = [
				[
					"self",
					1,
				],
				[
					"close",
					3,
				],
				[
					"near",
					2,
				],
				[
					"near-close",
					5,
				],
				[
					"far",
					7,
				],
				[
					"any",
					8,
				],
				[
					"spaces",
					9,
				],
			] as const;
			expect(
				yield* readEnabledFn(
					[
						...reach.map(([distance, count], index) =>
							rangeFn(420 + index, any, distance, {
								min: count,
								max: count,
							}),
						),
						rangeFn(
							427,
							{
								type: "group",
								groupUid: U.group,
							},
							"far",
							{
								min: 1,
								max: 1,
							},
						),
					],
					[
						{
							itemUid: U.owner,
							x: 1,
							y: 2,
						},
						{
							itemUid: U.stock,
							x: 3,
							y: 2,
						},
						{
							itemUid: U.stock,
							x: 3,
							y: 3,
						},
						{
							itemUid: U.stock,
							x: 4,
							y: 2,
						},
						{
							itemUid: U.stock,
							x: 4,
							y: 4,
						},
						{
							itemUid: U.stock,
							x: 5,
							y: 2,
						},
						{
							itemUid: U.stock,
							x: 6,
							y: 2,
						},
					],
				),
			).toEqual(Array(8).fill(true));
		}),
);
