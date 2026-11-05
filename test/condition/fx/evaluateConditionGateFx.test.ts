import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { expect, it, vi } from "vitest";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { lineRunRuntime, lineRunTestConfig } from "~test/production-job/support/lineRunTestRuntime";
import { logicConfig, logicDefinitions, snapshot } from "./evaluateConditionFx.test/fixture";

const origin = {
	scope: "board",
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
} as const;

it("pins the optional availability Condition to the explicit runtime instead of ambient state", () => {
	const runtime = lineRunRuntime({
		permit: true,
	});
	const readFn = vi.fn(() =>
		lineRunRuntime({
			blocker: true,
		}),
	);
	const gate = Effect.runSync(
		evaluateConditionGateFx({
			definitions: lineRunTestConfig.items.workshop,
			origin,
			conditionUid: "condition:blocker",
			runtime,
		}).pipe(
			Effect.provideService(GameConfigFx, prepareGameConfigFn(lineRunTestConfig)),
			Effect.provideService(RuntimeFx, {
				read: Effect.sync(readFn),
			}),
		),
	);
	expect(gate).toMatchObject({
		active: false,
	});
	expect(readFn).not.toHaveBeenCalled();
});

it("permits omitted availability without invented facts and retains real Condition admission failures", () => {
	const gate = {
		definitions: logicDefinitions,
		conditionUid: "fail",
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
		conditionUid: "fail",
		ruleSetUid: "fail",
		ruleIndex: 1,
		hint: "Observed true",
	});
	const subject = snapshot.items[0];
	if (subject === undefined) throw new Error("Missing fixture subject");
	const errors = [
		{
			...gate,
			conditionUid: "pass",
			subject,
			subjectItemId: "different-subject",
		},
		{
			...gate,
			conditionUid: "preflight",
		},
		{
			...gate,
			conditionUid: "missing",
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
			definitionsUid: "owner",
			conditionUid: "pass",
			reason: "invalid-subject",
		},
		{
			_tag: "ConditionEvaluationError",
			definitionsUid: "owner",
			conditionUid: "preflight",
			reason: "missing-origin",
		},
		{
			_tag: "ConditionEvaluationError",
			definitionsUid: "owner",
			conditionUid: "missing",
			reason: "missing-condition",
		},
	]);
});
