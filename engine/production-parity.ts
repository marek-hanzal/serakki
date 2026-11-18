import type { ParityBinding } from "./parity-engines";
import assert from "node:assert/strict";
import { Effect } from "effect";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import {
	OutcomeFixtureSchema,
	runOutcomeTracesFx,
	startFn,
	advanceFn,
	stepFn,
	addOutcomeLineFn,
	type OutcomeTrace,
} from "./outcome-parity";

export const runProductionParityFx = Effect.fn("runProductionParityFx")(function* (
	input: unknown,
	bindings: readonly ParityBinding[],
) {
	const fixture = OutcomeFixtureSchema.parse(input);
	const forge = fixture.config.items[11];
	assert.ok(forge?.production);
	forge.conditions.push(
		ConditionSchema.parse({
			uid: 1000,
			title: "Unavailable",
			root: {
				type: "counter",
				counterUid: 1,
				min: 5.5,
			},
		}),
	);
	const denied = addOutcomeLineFn(fixture, 11, 1001, [], 100);
	const line = forge.production.lines.find(({ uid }) => uid === denied);
	assert.ok(line);
	line.available = 1000;
	const traces: OutcomeTrace[] = [
		{
			name: "disjoint-paid-start-guards-unbounded-counter-and-busy-owner",
			fixture,
			steps: [
				stepFn(startFn(25, 1001), "LineRunUnavailableError"),
				stepFn(startFn(25, 13), "LineRunUnavailableError"),
				stepFn(startFn(25, 4000000000), "ProductionLineNotFoundError"),
				stepFn(startFn(11, 18), "JobOwnerBusyError"),
				stepFn(startFn(25, 12)),
				stepFn(startFn(25, 12), "JobOwnerBusyError"),
				stepFn(startFn(17, 16)),
				stepFn(startFn(17, 16), "JobOwnerBusyError"),
				stepFn(advanceFn(1)),
				stepFn(advanceFn(1)),
			],
		},
	];
	// This is the former deep-input scenario, with independent globally unique group UIDs.
	const deep = OutcomeFixtureSchema.parse(input);
	const item = deep.config.items[11];
	assert.ok(item?.production?.lines[0]);
	let nested = ConditionSchema.parse({
		uid: 2100,
		title: "Deep input",
		root: {
			type: "counter",
			counterUid: 1,
			min: 0,
		},
	}).root;
	for (let depth = 0; depth < 64; depth++)
		nested = {
			type: "group",
			uid: 2000 + depth,
			title: "Nested",
			operator: "and",
			children: [
				nested,
			],
		};
	item.conditions.push({
		uid: 2100,
		title: "Deep input",
		root: nested,
	});
	item.production.lines[0].available = 2100;
	traces.push({
		name: "deep-condition-json-admission-and-paid-start",
		fixture: deep,
		steps: [
			stepFn(startFn(25, 12)),
			stepFn(advanceFn(1)),
		],
	});
	const startup = OutcomeFixtureSchema.parse(input);
	for (const room of startup.config.spaces) room.board = [];
	startup.config.spaces.find(({ uid }) => uid === 7)!.board = [
		{
			itemUid: 11,
			x: 0,
			y: 0,
		},
		{
			itemUid: 17,
			x: 1,
			y: 0,
		},
	];
	startup.config.spaces.find(({ uid }) => uid === 8)!.board = [
		{
			itemUid: 19,
			x: 0,
			y: 0,
		},
	];
	startup.config.spaces.find(({ uid }) => uid === 10)!.board = [
		{
			itemUid: 20,
			x: 0,
			y: 0,
		},
	];
	traces.push({
		name: "startup-space-array-and-board-array-allocation-order",
		fixture: startup,
		fresh: true,
		steps: [
			{
				command: {
					op: "game.start",
					payload: {},
				},
				checkFn: (_value, checkpoint) => {
					assert.deepEqual(
						checkpoint.state.spaces.map(({ id }) => id),
						[
							1,
							6,
							9,
						],
					);
					assert.deepEqual(
						checkpoint.state.items.map(({ id, revision, itemUid }) => [
							id,
							revision,
							itemUid,
						]),
						[
							[
								2,
								3,
								11,
							],
							[
								4,
								5,
								17,
							],
							[
								7,
								8,
								19,
							],
							[
								10,
								11,
								20,
							],
						],
					);
					assert.equal(checkpoint.identityCursor, 11);
					assert.equal(checkpoint.state.currentSpace, 1);
				},
			},
		],
	});
	return yield* runOutcomeTracesFx(traces, bindings);
});
