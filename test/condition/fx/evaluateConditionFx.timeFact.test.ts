import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { GameTimePeriodEnumSchema } from "~/game-time/schema/GameTimePeriodEnumSchema";
import { GameTimePhaseEnumSchema } from "~/game-time/schema/GameTimePhaseEnumSchema";
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import { evaluateFx, logicConfig, snapshot } from "./evaluateConditionFx.test/fixture";

const facts = [
	...GameTimePeriodEnumSchema.options,
	...GameTimePhaseEnumSchema.options,
];
const definitions = {
	uid: "owner",
	ruleSets: RuleSetSchema.array().parse(
		facts.map((fact) => ({
			uid: fact,
			title: fact,
			rules: [
				{
					type: "time-fact",
					atmosphereUid: "calendar",
					fact,
					hintTrue: "Observed time",
					hintFalse: "Other time",
				},
			],
		})),
	),
	conditions: facts.map((fact) => ({
		uid: fact,
		title: fact,
		ruleSets: [
			{
				ruleSetUid: fact,
				not: false,
			},
		],
	})),
};
const calendar = {
	uid: "calendar",
	title: "Late day",
	lighting: {
		...DefaultAtmosphereLighting,
		timing: {
			midnight: {
				time: 1380,
				duration: 90,
				width: 1,
			},
			dawn: {
				time: 480,
				duration: 45,
				width: 0.5,
			},
			noon: {
				time: 780,
				duration: 30,
				width: 1,
			},
			dusk: {
				time: 1200,
				duration: 60,
				width: 1,
			},
		},
	},
};
const config = {
	...logicConfig,
	atmospheres: [
		...logicConfig.atmospheres,
		calendar,
	],
};

// The selected authored calendar must override reference clock boundaries without following local light.
it("uses the selected cycle for all facts, boundaries and midnight wrap independently of local Atmosphere, visual fronts and context time", () => {
	const boundaries = [
		{
			time: 30,
			before: [
				"night",
				"midnight",
			],
			after: [
				"night",
			],
		},
		{
			time: 480,
			before: [
				"night",
			],
			after: [
				"day",
				"dawn",
			],
		},
		{
			time: 525,
			before: [
				"day",
				"dawn",
			],
			after: [
				"day",
			],
		},
		{
			time: 780,
			before: [
				"day",
			],
			after: [
				"day",
				"noon",
			],
		},
		{
			time: 810,
			before: [
				"day",
				"noon",
			],
			after: [
				"day",
			],
		},
		{
			time: 1200,
			before: [
				"day",
			],
			after: [
				"night",
				"dusk",
			],
		},
		{
			time: 1260,
			before: [
				"night",
				"dusk",
			],
			after: [
				"night",
			],
		},
		{
			time: 1380,
			before: [
				"night",
			],
			after: [
				"night",
				"midnight",
			],
		},
		{
			time: 0,
			before: [
				"night",
				"midnight",
			],
			after: [
				"night",
				"midnight",
			],
		},
	];
	for (const { time, before, after } of boundaries) {
		for (const [sampleTime, expected] of [
			[
				time === 0 ? 1439.9999 : time - 0.0001,
				before,
			],
			[
				time,
				after,
			],
		] as const) {
			for (const fact of facts) {
				const observed = expected.includes(fact);
				const result = Effect.runSync(
					evaluateFx(
						{
							definitions,
							conditionUid: fact,
							contextRuntime: {
								...snapshot,
								time: 720,
							},
						},
						config,
						Effect.succeed({
							...snapshot,
							time: sampleTime,
							atmosphereBySpace: {
								[snapshot.currentSpace]: {
									atmosphereUid: "dark",
									transition: {
										fromAtmosphereUid: "clock",
										duration: 60,
										elapsed: 30,
										sweep: {
											angle: null,
											softness: 0.5,
											irregularity: 0,
										},
									},
								},
							},
						}),
					),
				);
				expect(result.active, `${fact} at ${sampleTime}`).toBe(observed);
				expect(result.hint).toBe(observed ? "Observed time" : "Other time");
			}
		}
	}
	for (const lighting of [
		{
			type: "off" as const,
			maxBrightness: 0.9,
			shadowCapacity: 1,
		},
		{
			type: "fixed" as const,
			shadowCapacity: 1,
			frame: DefaultAtmosphereLighting.day,
		},
	]) {
		const noCycle = {
			...config,
			atmospheres: [
				{
					...calendar,
					lighting,
				},
			],
		};
		for (const fact of facts) {
			expect(
				Effect.runSync(
					evaluateFx(
						{
							definitions,
							conditionUid: fact,
						},
						noCycle,
					),
				).active,
			).toBe(false);
		}
	}
	const negated = {
		...definitions,
		ruleSets: definitions.ruleSets.map((set) => ({
			...set,
			rules: set.rules.map((rule) => ({
				...rule,
				not: true,
			})),
		})),
	};
	expect(
		Effect.runSync(
			evaluateFx(
				{
					definitions: negated,
					conditionUid: "dawn",
				},
				config,
				Effect.succeed({
					...snapshot,
					time: 525,
				}),
			),
		),
	).toMatchObject({
		active: true,
		hint: "Other time",
		hintField: "hintFalse",
	});
});

it("rejects a missing selected Atmosphere before a passing alternative can short-circuit it", () => {
	const result = Effect.runSync(
		evaluateFx(
			{
				definitions: {
					uid: "owner",
					ruleSets: RuleSetSchema.array().parse([
						{
							uid: "pass",
							title: "Pass",
							rules: [
								{
									type: "constant",
									value: true,
								},
							],
						},
						{
							uid: "missing",
							title: "Missing",
							rules: [
								{
									type: "time-fact",
									atmosphereUid: "missing",
									fact: "day",
								},
							],
						},
					]),
					conditions: [
						{
							uid: "check",
							title: "Check",
							ruleSets: [
								{
									ruleSetUid: "pass",
									not: false,
								},
								{
									ruleSetUid: "missing",
									not: false,
								},
							],
						},
					],
				},
				conditionUid: "check",
			},
			config,
		).pipe(Effect.result),
	);
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result))
		expect(result.failure).toMatchObject({
			_tag: "ConditionEvaluationError",
			reason: "missing-atmosphere",
			atmosphereUid: "missing",
			ruleSetUid: "missing",
			ruleIndex: 0,
		});
});
