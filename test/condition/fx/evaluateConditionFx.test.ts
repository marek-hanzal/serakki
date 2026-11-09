import { Effect, Result } from "effect";
import { expect, it, vi } from "vitest";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import {
	evaluateFx,
	logicConfig,
	logicDefinitions,
	origin,
	snapshot,
} from "./evaluateConditionFx.test/fixture";

it("selects ordered AND/OR explanations before primitive and RuleSet negation without filling an absent hint", () => {
	const results = [
		"pass",
		"fail",
		"or-success",
		"or-failure",
		"no-fallback",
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
			conditionUid: "pass",
			ruleSetUid: "pass",
			ruleIndex: 0,
		},
		{
			active: false,
			conditionUid: "fail",
			hint: "Observed true",
			ruleSetUid: "fail",
			ruleIndex: 1,
		},
		{
			active: true,
			conditionUid: "or-success",
			ruleSetUid: "fail",
			ruleIndex: 1,
		},
		{
			active: false,
			conditionUid: "or-failure",
			hint: "Observed false",
			ruleSetUid: "pass",
			ruleIndex: 0,
		},
		{
			active: true,
			conditionUid: "no-fallback",
			ruleSetUid: "silent",
			ruleIndex: 0,
		},
	]);
	const owner = logicConfig.itemById.get("owner");
	const water = logicConfig.itemById.get("water");
	if (owner === undefined || water === undefined) throw new Error("Missing fixture owners.");
	const owners = [
		{
			...owner,
			...logicDefinitions,
		},
		{
			...water,
			...logicDefinitions,
			uid: "water",
			conditions: logicDefinitions.conditions.map((condition) => ({
				...condition,
				root:
					condition.root.type === "group"
						? ((ruleSet: typeof condition.root) =>
								ruleSet.uid === "pass"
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
							conditionUid: "pass",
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
				conditionUid: "world",
				origin,
				subjectItemId: "visible",
				contextRuntime: {
					...snapshot,
					items: snapshot.items.map((item) =>
						item.id === "visible"
							? {
									...item,
									counters: {
										charge: {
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
		conditionUid: "world",
		ruleSetUid: "world",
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
							conditionUid: "night",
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
							conditionUid: "exact",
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
		uid: "nested",
		title: "Nested availability",
		root: {
			type: "group",
			uid: "all",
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
					uid: "neither",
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
							uid: "pair",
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
						uid: "owner",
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
		conditionUid: "nested",
		ruleSetUid: "pair",
		ruleIndex: 0,
		hint: "First blocker",
	});
	expect(checkFn(false)).toEqual({
		active: false,
		conditionUid: "nested",
		ruleSetUid: "all",
		ruleIndex: 0,
	});
});

it("rejects missing context and references in later alternatives even when the first alternative passes", () => {
	const attempts = [
		{
			props: {
				definitions: logicDefinitions,
				conditionUid: "preflight",
			},
			config: logicConfig,
		},
		{
			props: {
				definitions: logicDefinitions,
				conditionUid: "preflight",
				origin,
			},
			config: {
				...logicConfig,
				itemById: new Map(
					[
						...logicConfig.itemById,
					].filter(([uid]) => uid !== "water"),
				),
			},
		},
		{
			props: {
				definitions: logicDefinitions,
				conditionUid: "missing-condition",
			},
			config: logicConfig,
		},
		{
			props: {
				definitions: logicDefinitions,
				conditionUid: "preflight",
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
				conditionUid: "preflight",
				origin: {
					...origin,
					space: "missing-space",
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
			ruleSetUid: "world",
			ruleIndex: 1,
		},
		{
			_tag: "ItemNotFoundError",
			itemUid: "water",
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
			space: "missing-space",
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
		counterUid: "charge",
		min: 0,
	};
	const roots = [
		{
			type: "group",
			uid: "availability:or",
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
			uid: "availability:not",
			title: "",
			operator: "and",
			not: true,
			children: [
				numeric,
			],
		},
		{
			type: "has-counter",
			counterUid: "charge",
			not: true,
		},
		{
			type: "group",
			uid: "availability:mixed",
			title: "",
			operator: "or",
			children: [
				{
					type: "has-counter",
					counterUid: "charge",
					not: true,
				},
				numeric,
			],
		},
	];
	const actual = roots.map((root, index) => {
		const condition = ConditionSchema.parse({
			uid: `optional:${index}`,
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
				uid: "fuel",
				title: "Fuel",
			},
		],
	};
	const condition = ConditionSchema.parse({
		uid: "requires-equipment",
		title: "Requires equipment",
		root: {
			type: "group",
			uid: "equipment",
			title: "",
			operator: "or",
			children: [
				{
					type: "counter",
					counterUid: "charge",
					min: 1,
				},
				{
					type: "counter",
					counterUid: "fuel",
					min: 1,
					hint: "Equip a fuel counter",
				},
				{
					type: "counter",
					counterUid: "charge",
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
		ruleSetUid: "equipment",
		ruleIndex: 1,
		hint: "Equip a fuel counter",
	});
	expect(evaluate(false)).toEqual({
		active: false,
		conditionUid: condition.uid,
		ruleSetUid: "equipment",
		ruleIndex: 0,
	});
});
