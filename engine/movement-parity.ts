import type { ParityBinding } from "./parity-engines";
import assert from "node:assert/strict";
import { Effect } from "effect";
import {
	OutcomeFixtureSchema,
	runOutcomeTracesFx,
	addOutcomeLineFn,
	startFn,
	advanceFn,
	stepFn,
	type OutcomeTrace,
} from "./outcome-parity";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

export const runMovementParityFx = Effect.fn("runMovementParityFx")(function* (
	input: unknown,
	bindings: readonly ParityBinding[],
) {
	const traces: OutcomeTrace[] = [];
	const add = (
		name: string,
		outcomes: OutcomeSchema.Type[],
		steps = 4,
		assertFinal?: OutcomeTrace["assertFinal"],
	) => {
		const fixture = OutcomeFixtureSchema.parse(input);
		addOutcomeLineFn(fixture, 14, 1000, outcomes);
		traces.push({
			name,
			fixture,
			assertFinal,
			steps: [
				stepFn(startFn(13, 1000)),
				...Array.from(
					{
						length: steps,
					},
					() => stepFn(advanceFn(1)),
				),
			],
		});
	};
	add(
		"move-live-selector-route-and-contact",
		[
			{
				type: "move",
				target: {
					type: "item",
					itemUid: 19,
				},
			},
			{
				type: "move",
				target: {
					type: "item",
					itemUid: 19,
				},
			},
			{
				type: "move",
				target: {
					type: "item",
					itemUid: 19,
				},
			},
			{
				type: "move",
				target: {
					type: "item",
					itemUid: 19,
				},
			},
		],
		undefined,
		({ state, random }) => {
			assert.deepEqual(
				state.items.find(({ id }) => id === 13),
				{
					id: 13,
					revision: 14,
					itemUid: 14,
					location: {
						space: 1,
						position: {
							x: 0,
							y: 1,
						},
					},
					counters: {
						1: {
							min: 0,
							max: 1,
							value: 0,
						},
						2: {
							min: 0,
							max: 1000,
							value: 0,
						},
					},
				},
			);
			assert.equal(state.jobs.find(({ ownerItemId }) => ownerItemId === 13)?.remainingMs, 0);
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
	);
	add(
		"move-empty-target-keeps-paid-ready-work",
		[
			{
				type: "counter",
				counterUid: 2,
				delta: 3,
			},
			{
				type: "move",
				target: {
					type: "item",
					itemUid: 23,
				},
			},
		],
		undefined,
		({ state }) => {
			const owner = state.items.find(({ id }) => id === 13);
			assert.equal(owner?.counters?.[2]?.value, 0);
			assert.equal(owner?.revision, 14);
			assert.deepEqual(owner?.location, {
				space: 1,
				position: {
					x: 0,
					y: 1,
				},
			});
			assert.equal(state.jobs.find(({ ownerItemId }) => ownerItemId === 13)?.remainingMs, 0);
		},
	);
	add(
		"move-wander-global-stream",
		[
			{
				type: "move",
			},
			{
				type: "move",
			},
		],
		undefined,
		({ state, random }) => {
			assert.deepEqual(state.items.find(({ id }) => id === 13)?.location, {
				space: 1,
				position: {
					x: 1,
					y: 0,
				},
			});
			assert.deepEqual(
				random,
				[
					12295,
					1029,
					1029,
					25165824,
				],
			);
			assert.equal(state.jobs.length, 0);
		},
	);
	add(
		"retired-exact-self-does-not-rebind-move",
		[
			{
				type: "replace",
				itemUid: 23,
			},
			{
				type: "move",
			},
			{
				type: "counter",
				counterUid: 2,
				delta: 99,
			},
		],
		undefined,
		({ state, random }) => {
			assert.equal(
				state.items.some(({ id }) => id === 13),
				false,
			);
			const successor = state.items.find(({ itemUid }) => itemUid === 23);
			assert.ok(successor);
			assert.deepEqual(successor.location, {
				space: 1,
				position: {
					x: 0,
					y: 1,
				},
			});
			assert.equal(successor.counters?.[6]?.value, 0);
			assert.equal(state.jobs.length, 0);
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
	);
	for (const destination of [
		"previous",
		{
			type: "space",
			spaceUid: 10,
		},
	] as const) {
		add(
			`self-drop-${typeof destination === "string" ? destination : "remote"}-preserves-owned-room`,
			[
				{
					type: "item",
					subject: "self",
					placement: "drop",
					destination,
				},
			],
		);
	}
	add(
		"positioned-spawn-admits-global-board-without-contact",
		[
			{
				type: "item",
				subject: "item",
				itemUid: 23,
				quantity: {
					min: 2,
					max: 2,
				},
				placement: "drop",
				target: {
					type: "position",
					spaceUid: 11,
					x: 1,
					y: 0,
				},
			},
		],
		undefined,
		({ state }) => {
			const board = state.spaces.find(
				({ creatingDef, ownerId }) => creatingDef === 11 && ownerId === 0,
			);
			assert.ok(board);
			assert.deepEqual(
				state.items.filter(({ itemUid }) => itemUid === 23).map(({ location }) => location),
				[
					{
						space: board.id,
						position: {
							x: 0,
							y: 0,
						},
					},
					{
						space: board.id,
						position: {
							x: 2,
							y: 0,
						},
					},
				],
			);
			assert.equal(
				state.items.find(
					({ location, itemUid }) => location.space === board.id && itemUid === 19,
				)?.counters?.[3]?.value,
				0,
			);
			assert.equal(state.currentSpace, 1);
		},
	);
	add(
		"positioned-spawn-capacity-block-rolls-back-earlier-counter",
		[
			{
				type: "counter",
				counterUid: 2,
				delta: 1,
			},
			{
				type: "item",
				subject: "item",
				itemUid: 23,
				quantity: {
					min: 64,
					max: 64,
				},
				placement: "drop",
				target: {
					type: "position",
					spaceUid: 11,
					x: 1,
					y: 0,
				},
			},
		],
		undefined,
		({ state }) => {
			assert.equal(
				state.spaces.some(({ creatingDef }) => creatingDef === 11),
				false,
			);
			assert.equal(
				state.items.some(({ itemUid }) => itemUid === 23),
				false,
			);
			assert.equal(state.items.find(({ id }) => id === 13)?.counters?.[2]?.value, 0);
			assert.equal(state.items.find(({ id }) => id === 13)?.revision, 14);
			assert.equal(state.jobs.find(({ ownerItemId }) => ownerItemId === 13)?.remainingMs, 0);
		},
	);
	return yield* runOutcomeTracesFx(traces, bindings);
});
