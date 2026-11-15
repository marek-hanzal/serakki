import { Effect, Result } from "effect";
import { expect, it, vi } from "vitest";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
import { QueryTestUids } from "~test/item-query/fx/queryFx.snapshot.test/fixture";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import {
	evaluateFx,
	logicConfig,
	logicDefinitions,
	origin,
	snapshot,
	ConditionTestUids,
	ConditionRuntimeIds,
} from "./evaluateConditionFx.test/fixture";

const Uids = {
	nested: 2001,
	all: 2101,
	neither: 2102,
	pair: 2103,
	missingCondition: 2002,
	missingSpace: 9001,
	optionalOr: 2003,
	optionalNot: 2004,
	optionalPresence: 2005,
	optionalMixed: 2006,
	availabilityOr: 2104,
	availabilityNot: 2105,
	availabilityMixed: 2106,
	fuel: 602,
	requiresEquipment: 2007,
	equipment: 2107,
} as const;

it("selects ordered AND/OR explanations before primitive and RuleSet negation without filling an absent hint", () => {
	const results = [
		ConditionTestUids.pass,
		ConditionTestUids.fail,
		ConditionTestUids.orSuccess,
		ConditionTestUids.orFailure,
		ConditionTestUids.noFallback,
	].map((conditionUid) =>
		Effect.runSync(
			evaluateFx(
				{
					conditionUid,
					definitions: logicDefinitions,
				},
				logicConfig,
			),
		),
	);
	expect(results).toEqual([
		{
			active: true,
			conditionUid: ConditionTestUids.pass,
			ruleSetUid: ConditionTestUids.passGroup,
			ruleIndex: 0,
		},
		{
			active: false,
			conditionUid: ConditionTestUids.fail,
			hint: "Observed true",
			ruleSetUid: ConditionTestUids.failGroup,
			ruleIndex: 1,
		},
		{
			active: true,
			conditionUid: ConditionTestUids.orSuccess,
			ruleSetUid: ConditionTestUids.orSuccessFail,
			ruleIndex: 1,
		},
		{
			active: false,
			conditionUid: ConditionTestUids.orFailure,
			hint: "Observed false",
			ruleSetUid: ConditionTestUids.orFailurePass,
			ruleIndex: 0,
		},
		{
			active: true,
			conditionUid: ConditionTestUids.noFallback,
			ruleSetUid: ConditionTestUids.noFallbackSilent,
			ruleIndex: 0,
		},
	]);
	const owner = logicConfig.itemById.get(QueryTestUids.owner);
	const water = logicConfig.itemById.get(QueryTestUids.water);
	if (owner === undefined || water === undefined) throw new Error("Missing fixture owners.");
	const owners = [
		{
			...owner,
			...logicDefinitions,
		},
		{
			...water,
			...logicDefinitions,
			uid: QueryTestUids.water,
			conditions: logicDefinitions.conditions.map((condition) => ({
				...condition,
				root:
					condition.root.type === "group"
						? ((ruleSet: typeof condition.root) =>
								ruleSet.uid === ConditionTestUids.passGroup
									? ConditionSchema.shape.root.parse({
											...ruleSet,
											children: [
												{
													type: "time",
													min: 600,
													max: 900,
													not: false,
												},
											],
										})
									: ruleSet)(condition.root)
						: condition.root,
			})),
		},
	];
	const scoped = {
		...logicConfig,
		itemById: new Map(
			owners.map((item) => [
				item.uid,
				item,
			]),
		),
	};
	expect(
		owners.map(
			(definitions) =>
				Effect.runSync(
					evaluateFx(
						{
							conditionUid: ConditionTestUids.pass,
							definitions,
						},
						scoped,
					),
				).active,
		),
	).toEqual([
		true,
		false,
	]);
});

it("combines query, counter, Space and time facts against one captured Runtime and keeps inclusive overnight and exact fractional clock semantics", () => {
	const index = Effect.runSync(createRuntimeItemIndexFx());
	index.readPopulationFn(snapshot.items);
	const readFn = vi
		.fn(() => snapshot)
		.mockReturnValueOnce(snapshot)
		.mockReturnValue({
			...snapshot,
			time: 720,
			items: [],
		});
	const result = Effect.runSync(
		evaluateFx(
			{
				definitions: logicDefinitions,
				conditionUid: ConditionTestUids.world,
				origin,
				subjectItemId: ConditionRuntimeIds.visible,
				contextRuntime: {
					...snapshot,
					items: snapshot.items.map((item) =>
						item.id === ConditionRuntimeIds.visible
							? {
									...item,
									counters: {
										[ConditionTestUids.charge]: {
											min: 0,
											value: 0,
										},
									},
								}
							: item,
					),
				},
			},
			logicConfig,
			Effect.sync(readFn),
		).pipe(Effect.provideService(RuntimeItemIndexFx, index)),
	);
	expect(result).toEqual({
		active: true,
		conditionUid: ConditionTestUids.world,
		ruleSetUid: ConditionTestUids.worldGroup,
		ruleIndex: 0,
	});
	expect(readFn).toHaveBeenCalledTimes(1);
	expect(
		[
			1320,
			360,
			720,
		].map(
			(time) =>
				Effect.runSync(
					evaluateFx(
						{
							definitions: logicDefinitions,
							conditionUid: ConditionTestUids.night,
						},
						logicConfig,
						Effect.succeed({
							...snapshot,
							time,
						}),
					),
				).active,
		),
	).toEqual([
		true,
		true,
		false,
	]);
	expect(
		[
			360.25,
			360.2501,
		].map(
			(time) =>
				Effect.runSync(
					evaluateFx(
						{
							definitions: logicDefinitions,
							conditionUid: ConditionTestUids.exact,
						},
						logicConfig,
						Effect.succeed({
							...snapshot,
							time,
						}),
					),
				).active,
		),
	).toEqual([
		true,
		false,
	]);
});

it("selects an ordered blocking hint through nested NOT while boolean consumers stop at the silent blocker", () => {
	const at = snapshot.time;
	const condition = ConditionSchema.parse({
		uid: Uids.nested,
		title: "Nested availability",
		root: {
			type: "group",
			uid: Uids.all,
			title: "",
			operator: "and",
			children: [
				{
					type: "time",
					min: at,
					max: at,
					not: true,
				},
				{
					type: "group",
					uid: Uids.neither,
					title: "",
					operator: "or",
					not: true,
					children: [
						{
							type: "time",
							min: at,
							max: at,
						},
						{
							type: "group",
							uid: Uids.pair,
							title: "",
							operator: "and",
							children: [
								{
									type: "time",
									min: at,
									max: at,
									hint: "First blocker",
								},
								{
									type: "time",
									min: at,
									max: at,
									hint: "Second blocker",
								},
							],
						},
					],
				},
			],
		},
	});
	const checkFn = (explain: boolean) =>
		Effect.runSync(
			evaluateFx(
				{
					conditionUid: condition.uid,
					definitions: {
						uid: QueryTestUids.owner,
						conditions: [
							condition,
						],
					},
					explain,
				},
				logicConfig,
			),
		);
	expect(checkFn(true)).toEqual({
		active: false,
		conditionUid: Uids.nested,
		ruleSetUid: Uids.pair,
		ruleIndex: 0,
		hint: "First blocker",
	});
	expect(checkFn(false)).toEqual({
		active: false,
		conditionUid: Uids.nested,
		ruleSetUid: Uids.all,
		ruleIndex: 0,
	});
});

it("rejects missing context and references in later alternatives even when the first alternative passes", () => {
	const attempts = [
		{
			props: {
				definitions: logicDefinitions,
				conditionUid: ConditionTestUids.preflight,
			},
			config: logicConfig,
		},
		{
			props: {
				definitions: logicDefinitions,
				conditionUid: ConditionTestUids.preflight,
				origin,
			},
			config: {
				...logicConfig,
				itemById: new Map(
					[
						...logicConfig.itemById,
					].filter(([uid]) => uid !== QueryTestUids.water),
				),
			},
		},
		{
			props: {
				definitions: logicDefinitions,
				conditionUid: Uids.missingCondition,
			},
			config: logicConfig,
		},
		{
			props: {
				definitions: logicDefinitions,
				conditionUid: ConditionTestUids.preflight,
				origin: {
					...origin,
					position: {
						x: 3,
						y: 0,
					},
				},
			},
			config: logicConfig,
		},
		{
			props: {
				definitions: logicDefinitions,
				conditionUid: ConditionTestUids.preflight,
				origin: {
					...origin,
					space: Uids.missingSpace,
				},
			},
			config: logicConfig,
		},
	];
	const failures = attempts.map(({ props, config }) => {
		const result = Effect.runSync(evaluateFx(props, config).pipe(Effect.result));
		if (Result.isSuccess(result)) throw new Error("An invalid Condition evaluation succeeded.");
		return result.failure;
	});
	expect(failures).toMatchObject([
		{
			_tag: "ConditionEvaluationError",
			reason: "missing-origin",
			ruleSetUid: ConditionTestUids.preflightWorld,
			ruleIndex: 1,
		},
		{
			_tag: "ItemNotFoundError",
			itemUid: QueryTestUids.water,
		},
		{
			_tag: "ConditionEvaluationError",
			reason: "missing-condition",
		},
		{
			_tag: "ConditionEvaluationError",
			reason: "invalid-origin",
		},
		{
			_tag: "SpaceNotFoundError",
			space: Uids.missingSpace,
		},
	]);
});

// Missing inherited numerical state must not become a passing gate through OR or NOT.
it("keeps whole-Condition numeric availability outside boolean logic while presence remains negatable", () => {
	const subject = snapshot.items[0];
	const missing = {
		...snapshot,
		items: snapshot.items.map((item) => ({
			...item,
			counters: undefined,
		})),
	};
	const numeric = {
		type: "counter",
		counterUid: ConditionTestUids.charge,
		min: 0,
	};
	const roots = [
		{
			type: "group",
			uid: Uids.availabilityOr,
			title: "",
			operator: "or",
			children: [
				{
					type: "time",
					min: 0,
					max: 1439,
				},
				numeric,
			],
		},
		{
			type: "group",
			uid: Uids.availabilityNot,
			title: "",
			operator: "and",
			not: true,
			children: [
				numeric,
			],
		},
		{
			type: "has-counter",
			counterUid: ConditionTestUids.charge,
			not: true,
		},
		{
			type: "group",
			uid: Uids.availabilityMixed,
			title: "",
			operator: "or",
			children: [
				{
					type: "has-counter",
					counterUid: ConditionTestUids.charge,
					not: true,
				},
				numeric,
			],
		},
	];
	const conditionUids = [
		Uids.optionalOr,
		Uids.optionalNot,
		Uids.optionalPresence,
		Uids.optionalMixed,
	];
	const actual = roots.map((root, index) => {
		const condition = ConditionSchema.parse({
			uid: conditionUids[index],
			title: "Optional inherited Counter",
			root,
		});
		return Effect.runSync(
			evaluateFx(
				{
					conditionUid: condition.uid,
					definitions: {
						uid: subject.item.uid,
						conditions: [
							condition,
						],
					},
					subjectItemId: subject.id,
				},
				logicConfig,
				Effect.succeed(missing),
			),
		).active;
	});
	expect(actual).toEqual([
		false,
		false,
		true,
		false,
	]);
});

it("explains the first missing numeric Counter with a hint after a silent missing Counter", () => {
	const subject = snapshot.items[0];
	const missing = {
		...snapshot,
		items: snapshot.items.map((item) => ({
			...item,
			counters: undefined,
		})),
	};
	const config = {
		...logicConfig,
		counters: [
			...logicConfig.counters,
			{
				uid: Uids.fuel,
				title: "Fuel",
			},
		],
	};
	const condition = ConditionSchema.parse({
		uid: Uids.requiresEquipment,
		title: "Requires equipment",
		root: {
			type: "group",
			uid: Uids.equipment,
			title: "",
			operator: "or",
			children: [
				{
					type: "counter",
					counterUid: ConditionTestUids.charge,
					min: 1,
				},
				{
					type: "counter",
					counterUid: Uids.fuel,
					min: 1,
					hint: "Equip a fuel counter",
				},
				{
					type: "counter",
					counterUid: ConditionTestUids.charge,
					min: 1,
					hint: "Equip a charge counter",
				},
			],
		},
	});
	const evaluate = (explain: boolean) =>
		Effect.runSync(
			evaluateFx(
				{
					conditionUid: condition.uid,
					definitions: {
						uid: subject.item.uid,
						conditions: [
							condition,
						],
					},
					subjectItemId: subject.id,
					explain,
				},
				config,
				Effect.succeed(missing),
			),
		);
	expect(evaluate(true)).toEqual({
		active: false,
		conditionUid: condition.uid,
		ruleSetUid: Uids.equipment,
		ruleIndex: 1,
		hint: "Equip a fuel counter",
	});
	expect(evaluate(false)).toEqual({
		active: false,
		conditionUid: condition.uid,
		ruleSetUid: Uids.equipment,
		ruleIndex: 0,
	});
});
