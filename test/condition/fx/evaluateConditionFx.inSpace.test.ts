import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { evaluateFx, logicConfig, origin, snapshot } from "./evaluateConditionFx.test/fixture";

const definitions = {
	uid: "space-consumer",
	conditions: [
		{
			uid: "check",
			title: "Check",
			ruleSets: [
				RuleSetSchema.parse({
					uid: "room",
					title: "Room",
					rules: [
						{
							type: "in-space",
							spaceUid: "home",
							hintTrue: "At home",
							hintFalse: "Away from home",
						},
					],
					not: false,
				}),
			],
		},
		{
			uid: "condition:" + "pass",
			title: "Pass",
			ruleSets: [
				RuleSetSchema.parse({
					uid: "pass",
					title: "Pass",
					rules: [
						{
							type: "constant",
							value: true,
						},
					],
					not: false,
				}),
			],
		},
	],
};

it("matches global and independent Item-bound instances without Self, and uses the admitted active definition after reset", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const rooms = [
				"owner-a",
				"owner-b",
			].map((ownerItemId) =>
				readSpaceInstanceIdFn({
					spaceUid: "home",
					ownerItemId,
				}),
			);
			const world = {
				...snapshot,
				items: [],
				spaceUidByInstance: {
					...snapshot.spaceUidByInstance,
					...Object.fromEntries(
						rooms.map((id) => [
							id,
							"home",
						]),
					),
				},
			};
			for (const space of [
				origin.space,
				...rooms,
			]) {
				expect(
					yield* evaluateFx(
						{
							definitions,
							conditionUid: "check",
							origin: {
								...origin,
								space,
							},
						},
						logicConfig,
						Effect.succeed(world),
					),
				).toMatchObject({
					active: true,
					hint: "At home",
				});
			}
			expect(
				(yield* evaluateFx(
					{
						definitions,
						conditionUid: "check",
						origin: {
							...origin,
							space: world.currentSpace,
						},
					},
					logicConfig,
					Effect.succeed(world),
				)).active,
			).toBe(false);
			const reset = yield* resetSpaceRuntimeFx({
				runtime: world,
				space: origin.space,
				spaceUid: "away",
			}).pipe(Effect.provideService(GameConfigFx, logicConfig));
			expect(reset.runtime.spaceUidByInstance[origin.space]).toBe("away");
			const negated = {
				...definitions,
				conditions: definitions.conditions.map((condition) => ({
					...condition,
					ruleSets: condition.ruleSets.map((set) => ({
						...set,
						rules: set.rules.map((rule) => ({
							...rule,
							not: true,
						})),
					})),
				})),
			};
			expect(
				yield* evaluateFx(
					{
						definitions: negated,
						conditionUid: "check",
						origin,
						contextRuntime: reset.runtime,
					},
					logicConfig,
					Effect.succeed(world),
				),
			).toMatchObject({
				active: true,
				hint: "Away from home",
				hintField: "hintFalse",
			});
			// A nested operation may admit a new room absent from the outer pinned facts.
			expect(
				(yield* evaluateFx(
					{
						definitions,
						conditionUid: "check",
						origin: {
							...origin,
							space: rooms[0],
						},
						contextRuntime: world,
					},
					logicConfig,
				)).active,
			).toBe(true);
		}),
	);
});

it("rejects missing origin, initialized instance or selected definition before a passing alternative short-circuits", () => {
	const preflight = {
		...definitions,
		conditions: [
			{
				uid: "check",
				title: "Check",
				ruleSets: [
					RuleSetSchema.parse({
						uid: "pass",
						title: "Pass",
						rules: [
							{
								type: "constant",
								value: true,
							},
						],
						not: false,
					}),
					RuleSetSchema.parse({
						uid: "room",
						title: "Room",
						rules: [
							{
								type: "in-space",
								spaceUid: "home",
								hintTrue: "At home",
								hintFalse: "Away from home",
							},
						],
						not: false,
					}),
				],
			},
		],
	};
	for (const [props, config, expected] of [
		[
			{
				definitions: preflight,
				conditionUid: "check",
			},
			logicConfig,
			{
				_tag: "ConditionEvaluationError",
				reason: "missing-origin",
			},
		],
		[
			{
				definitions: preflight,
				conditionUid: "check",
				origin: {
					...origin,
					space: "absent",
				},
			},
			logicConfig,
			{
				_tag: "SpaceNotFoundError",
				space: "absent",
			},
		],
		[
			{
				definitions: preflight,
				conditionUid: "check",
				origin,
			},
			{
				...logicConfig,
				spaces: logicConfig.spaces.filter(({ uid }) => uid !== "home"),
			},
			{
				_tag: "ConditionEvaluationError",
				reason: "missing-space",
				spaceUid: "home",
			},
		],
	] as const) {
		const result = Effect.runSync(evaluateFx(props, config).pipe(Effect.result));
		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result)) expect(result.failure).toMatchObject(expected);
	}
});
