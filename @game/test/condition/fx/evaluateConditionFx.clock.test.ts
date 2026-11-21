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
			time,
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
		1320,
		true,
		false,
	],
	[
		0,
		true,
		false,
	],
	[
		360.25,
		true,
		true,
	],
	[
		360.2501,
		false,
		false,
	],
	[
		1319.9999,
		false,
		false,
	],
] as const)(
	"keeps overnight endpoints and exact fractional equality inclusive at %s",
	([time, overnight, exact]) =>
		Effect.gen(function* () {
			expect(
				yield* readEnabledFn(
					[
						{
							uid: 310,
							title: "Overnight",
							root: {
								type: "time",
								min: 1320,
								max: 360.25,
							},
						},
						{
							uid: 311,
							title: "Exact",
							root: {
								type: "time",
								min: 360.25,
								max: 360.25,
							},
						},
					],
					time,
				),
			).toEqual({
				310: overnight,
				311: exact,
			});
		}),
);

it.effect.each([
	[
		1409.8999,
		U.dusk,
	],
	[
		1409.9,
		U.dusk,
	],
	[
		0,
		U.dusk,
	],
	[
		0.1,
		U.dawn,
	],
	[
		689.9999,
		U.dawn,
	],
	[
		690,
		U.dawn,
	],
	[
		719.9999,
		U.dawn,
	],
	[
		720,
		U.noon,
	],
	[
		1080,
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
