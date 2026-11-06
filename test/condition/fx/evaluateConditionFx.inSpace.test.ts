import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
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
			root: ConditionSchema.shape.root.parse({
				type: "group" as const,
				operator: "and" as const,
				uid: "room",
				title: "Room",
				children: [
					{
						type: "in-space",
						spaceUid: "home",
						hint: "Away from home",
					},
				],
				not: false,
			}),
		},
		{
			uid: "condition:" + "pass",
			title: "Pass",
			root: ConditionSchema.shape.root.parse({
				type: "group" as const,
				operator: "and" as const,
				uid: "pass",
				title: "Pass",
				children: [
					{
						type: "time",
						min: 0,
						max: 360,
					},
				],
				not: false,
			}),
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
					root:
						condition.root.type === "group"
							? ((set: typeof condition.root) => ({
									...set,
									children: set.children.map((rule) => ({
										...rule,
										not: true,
									})),
								}))(condition.root)
							: condition.root,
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
				root: {
					type: "group" as const,
					uid: "check:alternatives",
					title: "",
					operator: "or" as const,
					children: [
						ConditionSchema.shape.root.parse({
							type: "group" as const,
							operator: "and" as const,
							uid: "pass",
							title: "Pass",
							children: [
								{
									type: "time",
									min: 0,
									max: 360,
								},
							],
							not: false,
						}),
						ConditionSchema.shape.root.parse({
							type: "group" as const,
							operator: "and" as const,
							uid: "room",
							title: "Room",
							children: [
								{
									type: "in-space",
									spaceUid: "home",
									hint: "Away from home",
								},
							],
							not: false,
						}),
					],
				},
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
