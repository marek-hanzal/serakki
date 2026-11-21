import { Effect } from "effect";
import { expect, it } from "vitest";
import { ConditionTestUids as U } from "~test/condition/support/conditionTestConfig";
import { createConditionWorldFx } from "~test/condition/support/createConditionWorldFx";
import {
	missingCounterConditions,
	witnessConditions,
} from "./evaluateConditionFx.explanation.test/conditions";

const ownerId = 2;
const homeFx = (
	props: Omit<createConditionWorldFx.Props, "spaces" | "items">,
	counters?: createConditionWorldFx.Props["items"][number]["counters"],
) =>
	createConditionWorldFx({
		...props,
		spaces: [
			{
				id: 1,
				def: U.home,
			},
		],
		items: [
			{
				id: ownerId,
				itemUid: U.owner,
				space: 1,
				x: 0,
				y: 0,
				counters,
			},
		],
	});
const blockerFn = (conditionUid: number, ruleSetUid: number, ruleIndex: number) => ({
	enabled: false,
	ruleBlockers: [
		{
			type: "availability-unmet",
			conditionUid,
			ruleSetUid,
			ruleIndex,
			hasHint: true,
		},
	],
});

it("publishes the first relevant hinted rule without inventing a hint for a failed NOT group", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const world = yield* homeFx(
					{
						conditions: witnessConditions,
						ownerCounters: [
							{
								uid: U.counter,
								initial: 7,
								min: 0,
								max: 10,
							},
						],
						time: 360.25,
					},
					{
						[U.counter]: {
							value: 7,
							min: 0,
							max: 10,
						},
					},
				);
				expect(world.statusFn(ownerId)).toEqual({
					300: {
						enabled: true,
						ruleBlockers: [],
					},
					302: blockerFn(302, 303, 1),
					304: {
						enabled: false,
						ruleBlockers: [
							{
								type: "availability-unmet",
								conditionUid: 304,
								ruleSetUid: 305,
								ruleIndex: 0,
								hasHint: false,
							},
						],
					},
					306: blockerFn(306, 309, 0),
					70: blockerFn(70, 71, 1),
				});
			}),
		),
	);
});

it("disables the whole Condition on a missing Self Counter while has-counter stays negatable", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const world = yield* homeFx({
					conditions: missingCounterConditions,
				});
				expect(world.statusFn(ownerId)).toMatchObject({
					312: {
						enabled: false,
					},
					314: {
						enabled: false,
					},
					316: {
						enabled: true,
					},
					317: {
						enabled: false,
					},
					319: blockerFn(319, 320, 1),
					40: blockerFn(40, 41, 2),
				});
			}),
		),
	);
});
