import { Effect, Result } from "effect";
import { expect, it, vi } from "vitest";
import { evaluateFx, logicConfig, origin, snapshot } from "./evaluateConditionFx.test/fixture";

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
				},
				logicConfig,
			),
		),
	);
	expect(results).toEqual([
		{
			active: true,
			hint: "Observed false",
			ruleSetUid: "pass",
			ruleIndex: 0,
			hintField: "hintFalse",
		},
		{
			active: false,
			hint: "Observed true",
			ruleSetUid: "fail",
			ruleIndex: 1,
			hintField: "hintTrue",
		},
		{
			active: true,
			hint: "Observed true",
			ruleSetUid: "fail",
			ruleIndex: 1,
			hintField: "hintTrue",
		},
		{
			active: false,
			hint: "Observed false",
			ruleSetUid: "pass",
			ruleIndex: 0,
			hintField: "hintFalse",
		},
		{
			active: true,
			ruleSetUid: "silent",
			ruleIndex: 0,
			hintField: "hintTrue",
		},
	]);
});

it("combines every primitive against one captured Runtime and keeps inclusive overnight and exact fractional clock semantics", () => {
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
				conditionUid: "world",
				origin,
				subjectItemId: "sleeping",
			},
			logicConfig,
			Effect.sync(readFn),
		),
	);
	expect(result).toEqual({
		active: true,
		hint: "Frozen facts",
		ruleSetUid: "world",
		ruleIndex: 0,
		hintField: "hintTrue",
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

it("rejects missing context and references in later alternatives even when the first alternative passes", () => {
	const attempts = [
		{
			props: {
				conditionUid: "preflight",
			},
			config: logicConfig,
		},
		{
			props: {
				conditionUid: "preflight",
				origin,
			},
			config: logicConfig,
		},
		{
			props: {
				conditionUid: "preflight",
			},
			config: {
				...logicConfig,
				ruleSets: logicConfig.ruleSets.filter(({ uid }) => uid !== "world"),
			},
		},
		{
			props: {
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
				conditionUid: "missing-condition",
			},
			config: logicConfig,
		},
		{
			props: {
				conditionUid: "preflight",
				origin,
				subjectItemId: "missing-subject",
			},
			config: logicConfig,
		},
		{
			props: {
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
			_tag: "ConditionEvaluationError",
			reason: "missing-subject",
			ruleSetUid: "world",
			ruleIndex: 6,
		},
		{
			_tag: "ConditionEvaluationError",
			reason: "missing-ruleset",
			ruleSetUid: "world",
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
			_tag: "ItemNotFoundError",
			itemId: "missing-subject",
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
