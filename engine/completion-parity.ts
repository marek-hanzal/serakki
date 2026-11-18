import type { ParityBinding } from "./parity-engines";
import assert from "node:assert/strict";
import { Effect } from "effect";
import {
	OutcomeFixtureSchema,
	runOutcomeTracesFx,
	startFn,
	advanceFn,
	stepFn,
	addOutcomeLineFn,
	type OutcomeTrace,
} from "./outcome-parity";

export const runCompletionParityFx = Effect.fn("runCompletionParityFx")(function* (
	input: unknown,
	blockedInput: unknown,
	bindings: readonly ParityBinding[],
) {
	const fixture = OutcomeFixtureSchema.parse(input);
	const traces: OutcomeTrace[] = [
		{
			name: "paid-zero-duration-pinned-counter-time-and-outer-step-group",
			fixture,
			assertFinal: ({ state }) => {
				assert.equal(state.time, 720.1125);
				assert.deepEqual(state.jobs, []);
				assert.deepEqual(
					[
						5,
						3,
						7,
					].map((id) => state.items.find((item) => item.id === id)?.counters?.[1]),
					[
						{
							min: 5.2,
							max: 10,
							value: 5.7,
						},
						{
							min: 5.2,
							max: 10,
							value: 5.8,
						},
						{
							min: 5.2,
							max: 10,
							value: 5.5,
						},
					],
				);
			},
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
			assertFinal: ({ state }) => {
				assert.equal(state.time, 720.1125);
				assert.deepEqual(state.jobs, []);
				assert.deepEqual(
					[
						5,
						3,
						7,
					].map((id) => state.items.find((item) => item.id === id)?.counters?.[1]),
					[
						{
							min: 5.2,
							max: 10,
							value: 5.7,
						},
						{
							min: 5.2,
							max: 10,
							value: 5.8,
						},
						{
							min: 5.2,
							max: 10,
							value: 5.5,
						},
					],
				);
			},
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
			assertFinal: ({ state }) => {
				assert.equal(state.time, 100.0375);
				assert.equal(state.items.find(({ id }) => id === 3)?.counters?.[1]?.value, 5.6);
				assert.equal(state.items.find(({ id }) => id === 5)?.counters?.[1]?.value, 5.4);
				assert.deepEqual(state.jobs, []);
			},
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
			assertFinal: ({ state }) => {
				assert.equal(state.items.find(({ id }) => id === 5)?.counters?.[1]?.value, 5.5);
				assert.equal(state.time, 720.075);
				assert.deepEqual(state.jobs, []);
			},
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
		assertFinal: ({ state }) => {
			assert.deepEqual(state.jobs, []);
			assert.equal(state.items.find(({ id }) => id === 2)?.counters?.[1]?.value, 10);
			assert.equal(
				state.items.some(({ id }) => id === 4),
				false,
			);
			assert.equal(
				state.items.filter(({ itemUid }) => itemUid === 16 || itemUid === 17).length,
				2,
			);
			assert.equal(state.time, 900.0375);
		},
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
		assertFinal: ({ state, random, identityCursor }) => {
			assert.deepEqual(state.jobs, [
				{
					id: 8,
					ownerItemId: 2,
					productionUid: 1000,
					durationMs: 0,
					remainingMs: 0,
				},
			]);
			assert.deepEqual(
				state.items.map(({ id, revision }) => [
					id,
					revision,
				]),
				[
					[
						2,
						3,
					],
					[
						6,
						7,
					],
					[
						4,
						5,
					],
				],
			);
			assert.equal(identityCursor, 8);
			assert.deepEqual(
				random,
				[
					1,
					2,
					3,
					4,
				],
			);
		},
		steps: [
			stepFn(startFn(2, 1000)),
			stepFn(advanceFn(1)),
			stepFn(advanceFn(1)),
		],
	});
	return yield* runOutcomeTracesFx(traces, bindings);
});
