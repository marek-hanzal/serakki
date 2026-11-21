// long-file: 261 lines; one draw-order table compares the stream position and effects of each roll rule.
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import type { z } from "zod";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { RollTestUids as L, completeRollFx, counterFn } from "./RollDraws.test/fixture";

const groupedFn = (chance: number): z.input<typeof OutcomePlanSchema> => ({
	type: "roll",
	roll: [
		{
			chance,
			outcome: [
				counterFn(1),
				counterFn(2),
			],
		},
	],
});
const seed: GameRandomStateSchema.Type = [
	1,
	2,
	3,
	4,
];
const failing = [
	3527160853,
	3286000133,
	4198238221,
	583070848,
] as const;

// Draw order is part of the save contract: the next stream words pin how many draws each rule spent.
it.effect.each<{
	readonly name: string;
	readonly outcome: z.input<typeof OutcomePlanSchema>;
	readonly seed: GameRandomStateSchema.Type;
	readonly counter: number;
	readonly changes: number;
	readonly spawned: number;
	readonly random: GameRandomStateSchema.Type;
}>([
	{
		name: "a single eligible weighted set spends no selection draw",
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "sequence",
					available: L.closed,
					outcome: [
						counterFn(50),
					],
				},
				{
					type: "sequence",
					available: L.open,
					outcome: [
						counterFn(1),
					],
				},
			],
		},
		seed: [
			1,
			2,
			3,
			4,
		],
		counter: 6,
		changes: 1,
		spawned: 0,
		random: [
			1,
			2,
			3,
			4,
		],
	},
	{
		name: "a quantity range draws at its leaf before the next chance while 0% and 100% never draw",
		outcome: {
			type: "roll",
			roll: [
				{
					chance: 0,
					outcome: [
						counterFn(40),
					],
				},
				{
					chance: 100,
					outcome: [
						{
							type: "item",
							subject: "item",
							itemUid: L.target,
							quantity: {
								min: 1,
								max: 3,
							},
							placement: "drop",
						},
					],
				},
				{
					chance: 50,
					outcome: [
						counterFn(2),
					],
				},
			],
		},
		seed: [
			0x12345678,
			0x9abcdef0,
			0x13579bdf,
			0x2468ace1,
		],
		counter: 7,
		changes: 1,
		spawned: 2,
		random: [
			2494544584,
			1340152473,
			1780000718,
			2096433602,
		],
	},
	{
		name: "eligible weights can sum past 128 and select the cumulative interval with one draw",
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "sequence",
					weight: 64,
					outcome: [
						counterFn(1),
					],
				},
				{
					type: "sequence",
					weight: 128,
					outcome: [
						counterFn(2),
					],
				},
				{
					type: "sequence",
					weight: 64,
					outcome: [
						counterFn(3),
					],
				},
			],
		},
		seed: [
			1110993931,
			286554632,
			2431677446,
			2165318166,
		],
		counter: 7,
		changes: 1,
		spawned: 0,
		random: [
			...failing,
		],
	},
	{
		name: "one passing chance draw applies every sibling leaf of its roll group",
		outcome: groupedFn(50),
		seed: [
			27274249,
			25704967,
			31982592,
			12605441,
		],
		counter: 8,
		changes: 2,
		spawned: 0,
		random: [
			15224335,
			29364750,
			272377353,
			1125134346,
		],
	},
	{
		name: "a failing 1% roll discards every sibling leaf of its roll group",
		outcome: groupedFn(1),
		seed: [
			...failing,
		],
		counter: 5,
		changes: 0,
		spawned: 0,
		random: [
			857776784,
			3957087773,
			2428778008,
			3837013768,
		],
	},
])("$name", ({ outcome, seed, counter, changes, spawned, random }) =>
	Effect.gen(function* () {
		const result = yield* completeRollFx(outcome, seed);
		expect(result.counter).toBe(counter);
		expect(
			result.events.filter(
				(event) => Reflect.get(Object(event), "type") === "counter:changed",
			),
		).toHaveLength(changes);
		expect(result.spawned).toBe(spawned);
		expect(result.random).toEqual(random);
	}),
);

it.effect("evaluates availability before quantity and spends no draw on a rejected drop", () =>
	Effect.gen(function* () {
		const accepted = {
			type: "item",
			subject: "item",
			itemUid: L.target,
			quantity: {
				min: 2,
				max: 4,
			},
			placement: "random",
		} as const;
		const rejected = {
			...accepted,
			itemUid: L.source,
			available: L.closed,
		};
		const gated = yield* completeRollFx(
			{
				type: "sequence",
				outcome: [
					rejected,
					accepted,
				],
			},
			seed,
		);
		expect(gated.spawned).toBeGreaterThanOrEqual(2);
		expect(gated).toEqual(
			yield* completeRollFx(
				{
					type: "sequence",
					outcome: [
						accepted,
					],
				},
				seed,
			),
		);
	}),
);
