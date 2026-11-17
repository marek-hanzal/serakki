import { Effect } from "effect";
import {
	OutcomeFixtureSchema,
	runOutcomeTracesFx,
	startFn,
	advanceFn,
	stepFn,
	addOutcomeLineFn,
	type OutcomeTrace,
} from "./outcomes-shadow";

export const runCompletionShadowFx = Effect.fn("runCompletionShadowFx")(function* (
	input: unknown,
	blockedInput: unknown,
) {
	const fixture = OutcomeFixtureSchema.parse(input);
	const traces: OutcomeTrace[] = [
		{
			name: "paid-zero-duration-pinned-counter-time-and-outer-step-group",
			fixture,
			steps: [
				stepFn(startFn(5, 12)),
				stepFn(startFn(5, 12), "JobOwnerBusyError"),
				stepFn(startFn(3, 13)),
				stepFn(startFn(7, 17)),
				stepFn(advanceFn(0)),
				stepFn(advanceFn(3)),
			],
		},
		{
			name: "fixed-steps-split-clock-remote-cohorts",
			fixture,
			steps: [
				stepFn(startFn(5, 12)),
				stepFn(startFn(3, 13)),
				stepFn(startFn(7, 17)),
				stepFn(advanceFn(1)),
				stepFn(advanceFn(1)),
				stepFn(advanceFn(1)),
			],
		},
		{
			name: "early-completion-precedes-later-ready-job",
			fixture,
			steps: [
				stepFn(startFn(5, 14)),
				stepFn(startFn(3, 15)),
				stepFn(advanceFn(1)),
				stepFn(advanceFn(1)),
			],
		},
		{
			name: "run-while-pause-resume",
			fixture,
			steps: [
				stepFn(startFn(5, 16)),
				stepFn(advanceFn(1)),
				stepFn({
					op: "session.preferences",
					payload: {
						simpleMode: false,
						cheats: true,
					},
				}),
				stepFn({
					op: "cheat.setWorldTime",
					payload: {
						time: 0,
					},
				}),
				stepFn(advanceFn(1)),
				stepFn({
					op: "cheat.setWorldTime",
					payload: {
						time: 720,
					},
				}),
				stepFn(advanceFn(2)),
			],
		},
	];
	const blocked = OutcomeFixtureSchema.parse(blockedInput);
	traces.push({
		name: "blocked-paid-completion-keeps-job-and-retries-after-payment",
		fixture: blocked,
		steps: [
			stepFn(startFn(2, 10)),
			stepFn(advanceFn(1)),
			stepFn(startFn(6, 14)),
			stepFn(advanceFn(1)),
			stepFn(advanceFn(1)),
		],
	});
	const large = OutcomeFixtureSchema.parse(blockedInput);
	addOutcomeLineFn(large, 6, 1000, [
		{
			type: "item",
			subject: "item",
			itemUid: 16,
			quantity: {
				min: 2 ** 32,
				max: 2 ** 32,
			},
			placement: "drop",
		},
	]);
	traces.push({
		name: "large-quantity-is-ordinary-blocked-output",
		fixture: large,
		steps: [
			stepFn(startFn(2, 1000)),
			stepFn(advanceFn(1)),
			stepFn(advanceFn(1)),
		],
	});
	return yield* runOutcomeTracesFx(traces);
});
