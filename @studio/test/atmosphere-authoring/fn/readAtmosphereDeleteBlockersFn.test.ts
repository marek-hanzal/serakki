import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~studio/atmosphere-authoring/constant/DefaultAtmosphereLighting";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readAtmosphereDeleteBlockersFn } from "~studio/atmosphere-authoring/fn/readAtmosphereDeleteBlockersFn";
import { createProducerItem } from "~test/game-config-validation/support/gameValidationTestSource";
import {
	StudioTestUids as U,
	studioTestConfig,
} from "~test/project-authoring/support/studioTestPayload";

const unused = 302;
const dawn = 3;
const ruleFn = (phaseUid?: number) => ({
	type: "atmosphere-phase" as const,
	not: false,
	space: {
		type: "origin" as const,
	},
	atmosphereUid: U.atmosphere,
	phaseUid,
});
const config = prepareGameConfigFn(
	GameConfigSchema.parse({
		...studioTestConfig,
		atmospheres: [
			{
				uid: U.atmosphere,
				title: "Default",
				lighting: DefaultAtmosphereLighting,
			},
			{
				uid: unused,
				title: "Unused",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		spaces: studioTestConfig.spaces.slice(0, 1),
		items: {
			...studioTestConfig.items,
			102: createProducerItem({
				uid: 102,
				conditions: [
					{
						uid: 1101,
						title: "Dawn",
						root: ruleFn(dawn),
					},
					{
						uid: 1102,
						title: "Indoors",
						root: ruleFn(),
					},
				],
				lines: [],
				interval: [
					{
						uid: 1103,
						intervalMs: 100,
						type: "sequence",
						outcome: [
							{
								type: "atmosphere",
								durationMs: 60_000,
								atmosphereUid: U.atmosphere,
							},
						],
					},
				],
			}),
		},
	}),
);
const item = [
	"items",
	"102",
];

it("blocks an Atmosphere by its Space, Outcome and Rule references in one pass for every Atmosphere", () => {
	const blockers = readAtmosphereDeleteBlockersFn(
		config,
		new Set([
			U.atmosphere,
		]),
	);
	const paths = blockers.get(U.atmosphere)?.map(({ path }) => path);
	expect(paths).toHaveLength(4);
	expect(paths).toEqual(
		expect.arrayContaining([
			[
				"spaces",
				0,
				"atmosphereUid",
			],
			[
				...item,
				"interval",
				0,
				"outcome",
				0,
				"atmosphereUid",
			],
			[
				...item,
				"conditions",
				0,
				"root",
				"atmosphereUid",
			],
			[
				...item,
				"conditions",
				1,
				"root",
				"atmosphereUid",
			],
		]),
	);
	expect(
		readAtmosphereDeleteBlockersFn(
			config,
			new Set([
				U.atmosphere,
				unused,
			]),
		),
	).toEqual(blockers);
});

it("guards only the phases a Rule names", () => {
	const blockers = readAtmosphereDeleteBlockersFn(
		config,
		new Set(DefaultAtmosphereLighting.phases.map(({ uid }) => uid)),
	);
	expect([
		...blockers.keys(),
	]).toEqual([
		dawn,
	]);
	expect(blockers.get(dawn)?.map(({ path }) => path)).toEqual([
		[
			...item,
			"conditions",
			0,
			"root",
			"phaseUid",
		],
	]);
});
