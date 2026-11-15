import { Effect, Result } from "effect";
import { expect, it } from "vitest";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import {
	lineRunRuntime,
	lineRunTestConfig,
	LineRunTestUids,
	LineRunRuntimeIds,
} from "~test/production-job/support/lineRunTestRuntime";
import {
	logicConfig,
	logicDefinitions,
	snapshot,
	ConditionTestUids,
} from "./evaluateConditionFx.test/fixture";

import { QueryTestUids } from "~test/item-query/fx/queryFx.snapshot.test/fixture";

const origin = {
	space: LineRunRuntimeIds.home,
	position: {
		x: 0,
		y: 0,
	},
} as const;

it("pins the optional availability Condition to the explicit runtime instead of ambient state", () => {
	const runtime = lineRunRuntime({
		permit: true,
	});
	const gate = Effect.runSync(
		evaluateConditionGateFx({
			definitions: lineRunTestConfig.items[LineRunTestUids.workshop],
			origin,
			conditionUid: LineRunTestUids.workshopLogic.blocker,
			runtime,
		}).pipe(
			Effect.provideService(GameConfigFx, prepareGameConfigFn(lineRunTestConfig)),
			Effect.provideService(RuntimeFx, {
				read: Effect.die("The explicit gate must not read ambient Runtime."),
			}),
		),
	);
	expect(gate).toMatchObject({
		active: false,
	});
});

it("permits omitted availability without invented facts and retains real Condition admission failures", () => {
	const gate = {
		definitions: logicDefinitions,
		conditionUid: ConditionTestUids.fail,
		runtime: snapshot,
	};
	expect(
		Effect.runSync(
			evaluateConditionGateFx({
				definitions: logicDefinitions,
				runtime: snapshot,
			}).pipe(Effect.provideService(GameConfigFx, logicConfig)),
		),
	).toEqual({
		active: true,
	});
	expect(
		Effect.runSync(
			evaluateConditionGateFx(gate).pipe(Effect.provideService(GameConfigFx, logicConfig)),
		),
	).toEqual({
		active: false,
		conditionUid: ConditionTestUids.fail,
		ruleSetUid: ConditionTestUids.failGroup,
		ruleIndex: 1,
		hint: "Observed true",
	});
	const subject = snapshot.items[0];
	if (subject === undefined) throw new Error("Missing fixture subject");
	const errors = [
		{
			...gate,
			conditionUid: ConditionTestUids.pass,
			subject,
			subjectItemId: 9001,
		},
		{
			...gate,
			conditionUid: ConditionTestUids.preflight,
		},
		{
			...gate,
			conditionUid: 9002,
		},
	].map((props) => {
		const result = Effect.runSync(
			evaluateConditionGateFx(props).pipe(
				Effect.provideService(GameConfigFx, logicConfig),
				Effect.result,
			),
		);
		if (Result.isSuccess(result)) throw new Error("Expected admission rejection");
		return result.failure;
	});
	expect(errors).toMatchObject([
		{
			_tag: "ConditionEvaluationError",
			definitionsUid: QueryTestUids.owner,
			conditionUid: ConditionTestUids.pass,
			reason: "invalid-subject",
		},
		{
			_tag: "ConditionEvaluationError",
			definitionsUid: QueryTestUids.owner,
			conditionUid: ConditionTestUids.preflight,
			reason: "missing-origin",
		},
		{
			_tag: "ConditionEvaluationError",
			definitionsUid: QueryTestUids.owner,
			conditionUid: 9002,
			reason: "missing-condition",
		},
	]);
});
