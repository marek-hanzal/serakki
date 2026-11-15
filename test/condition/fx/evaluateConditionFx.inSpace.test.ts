import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { evaluateFx, logicConfig, origin, snapshot } from "./evaluateConditionFx.test/fixture";

import { QueryTestUids } from "~test/item-query/fx/queryFx.snapshot.test/fixture";

const Uids = {
	consumer: 104,
	check: 2001,
	pass: 2002,
	roomGroup: 2101,
	passGroup: 2102,
	alternatives: 2103,
	absentSpace: 9001,
} as const;

const definitions = {
	uid: Uids.consumer,
	conditions: [
		{
			uid: Uids.check,
			title: "Check",
			root: ConditionSchema.shape.root.parse({
				type: "group" as const,
				operator: "and" as const,
				uid: Uids.roomGroup,
				title: "Room",
				children: [
					{
						type: "in-space",
						spaceUid: QueryTestUids.home,
						hint: "Away from home",
					},
				],
				not: false,
			}),
		},
		{
			uid: Uids.pass,
			title: "Pass",
			root: ConditionSchema.shape.root.parse({
				type: "group" as const,
				operator: "and" as const,
				uid: Uids.passGroup,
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
			const ownedRows = [
				{
					id: 3001,
					ownerId: 4001,
					creatingDef: QueryTestUids.home,
					activeDef: QueryTestUids.home,
				},
				{
					id: 3002,
					ownerId: 4002,
					creatingDef: QueryTestUids.home,
					activeDef: QueryTestUids.home,
				},
			];
			const rooms = ownedRows.map(({ id }) => id);
			const world = {
				...snapshot,
				items: [],
				spaces: [
					...snapshot.spaces,
					...ownedRows,
				],
			};
			for (const space of [
				origin.space,
				...rooms,
			]) {
				expect(
					yield* evaluateFx(
						{
							definitions,
							conditionUid: Uids.check,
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
						conditionUid: Uids.check,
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
				spaceUid: QueryTestUids.away,
			}).pipe(
				Effect.provideService(GameConfigFx, logicConfig),
				Effect.provideService(RuntimeIdAllocatorFx, yield* makeRuntimeIdAllocatorFx(4002)),
			);
			expect(reset.runtime.spaces.find(({ id }) => id === origin.space)?.activeDef).toBe(
				QueryTestUids.away,
			);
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
						conditionUid: Uids.check,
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
						conditionUid: Uids.check,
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
				uid: Uids.check,
				title: "Check",
				root: {
					type: "group" as const,
					uid: Uids.alternatives,
					title: "",
					operator: "or" as const,
					children: [
						ConditionSchema.shape.root.parse({
							type: "group" as const,
							operator: "and" as const,
							uid: Uids.passGroup,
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
							uid: Uids.roomGroup,
							title: "Room",
							children: [
								{
									type: "in-space",
									spaceUid: QueryTestUids.home,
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
				conditionUid: Uids.check,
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
				conditionUid: Uids.check,
				origin: {
					...origin,
					space: Uids.absentSpace,
				},
			},
			logicConfig,
			{
				_tag: "SpaceNotFoundError",
				space: Uids.absentSpace,
			},
		],
		[
			{
				definitions: preflight,
				conditionUid: Uids.check,
				origin,
			},
			{
				...logicConfig,
				spaces: logicConfig.spaces.filter(({ uid }) => uid !== QueryTestUids.home),
			},
			{
				_tag: "ConditionEvaluationError",
				reason: "missing-space",
				spaceUid: QueryTestUids.home,
			},
		],
	] as const) {
		const result = Effect.runSync(evaluateFx(props, config).pipe(Effect.result));
		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result)) expect(result.failure).toMatchObject(expected);
	}
});
