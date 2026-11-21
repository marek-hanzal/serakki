import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import type { z } from "zod";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { ConditionTestUids as U } from "~test/condition/support/conditionTestConfig";
import { createConditionWorldFx } from "~test/condition/support/createConditionWorldFx";

const ownerId = 2;
const readEnabledFn = (conditions: z.input<typeof ConditionSchema>[], time: number) =>
	Effect.gen(function* () {
		const world = yield* createConditionWorldFx({
			conditions,
			timeOfDayMs: time,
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
					x: 0,
					y: 0,
				},
			],
		});
		return world.enabledFn(ownerId);
	});

it.effect.each([
	[
		64_799_999,
		false,
		false,
	],
	[
		64_800_000,
		true,
		false,
	],
	[
		86_399_999,
		true,
		false,
	],
	[
		0,
		false,
		true,
	],
	[
		21_614_999,
		false,
		true,
	],
	[
		21_615_000,
		false,
		false,
	],
] as const)(
	"uses exact half-open daily ranges at %s game milliseconds",
	([time, evening, morning]) =>
		Effect.gen(function* () {
			expect(
				yield* readEnabledFn(
					[
						{
							uid: 310,
							title: "Evening before midnight",
							root: {
								type: "time",
								min: 64_800_000,
								max: 0,
							},
						},
						{
							uid: 311,
							title: "Morning",
							root: {
								type: "time",
								min: 0,
								max: 21_615_000,
							},
						},
						{
							uid: 312,
							title: "Empty",
							root: {
								type: "time",
								min: 21_615_000,
								max: 21_615_000,
							},
						},
						{
							uid: 313,
							title: "Outside the evening range",
							root: {
								type: "time",
								min: 64_800_000,
								max: 0,
								not: true,
							},
						},
						{
							uid: 314,
							title: "Overnight",
							root: {
								type: "time",
								min: 64_800_000,
								max: 21_615_000,
							},
						},
					],
					time,
				),
			).toEqual({
				310: evening,
				311: morning,
				312: false,
				313: !evening,
				314: evening || morning,
			});
		}),
);

it.effect.each([
	[
		84_593_994,
		U.dusk,
	],
	[
		84_594_000,
		U.dusk,
	],
	[
		0,
		U.dusk,
	],
	[
		6_000,
		U.dawn,
	],
	[
		41_399_994,
		U.dawn,
	],
	[
		41_400_000,
		U.dawn,
	],
	[
		43_199_994,
		U.dawn,
	],
	[
		43_200_000,
		U.noon,
	],
	[
		64_800_000,
		U.dusk,
	],
] as const)(
	"keeps the logical Atmosphere phase through blends and before the first phase at %s",
	([time, phaseUid]) =>
		Effect.gen(function* () {
			const phases = [
				U.dawn,
				U.noon,
				U.dusk,
			];
			expect(
				yield* readEnabledFn(
					phases.map((uid) => ({
						uid: 500 + uid,
						title: `Phase ${uid}`,
						root: {
							type: "atmosphere-phase",
							space: {
								type: "origin",
							},
							atmosphereUid: U.atmosphere,
							phaseUid: uid,
						},
					})),
					time,
				),
			).toEqual(
				Object.fromEntries(
					phases.map((uid) => [
						500 + uid,
						uid === phaseUid,
					]),
				),
			);
		}),
);
