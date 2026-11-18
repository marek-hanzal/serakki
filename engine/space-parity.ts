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

export const runSpaceParityFx = Effect.fn("runSpaceParityFx")(function* (
	input: unknown,
	bindings: readonly ParityBinding[],
) {
	const traces: OutcomeTrace[] = [];
	const add = (
		name: string,
		outcomes: OutcomeSchema.Type[],
		extraSteps: OutcomeTrace["steps"] = [],
		assertFinal?: OutcomeTrace["assertFinal"],
	) => {
		const fixture = OutcomeFixtureSchema.parse(input);
		addOutcomeLineFn(fixture, 11, 1000, outcomes);
		traces.push({
			name,
			fixture,
			assertFinal,
			steps: [
				stepFn(startFn(3, 1000)),
				stepFn(advanceFn(1)),
				...extraSteps,
			],
		});
	};
	add(
		"atmosphere-same-target-is-noop",
		[
			{
				type: "atmosphere",
				atmosphereUid: 4,
				duration: 0,
			},
			{
				type: "atmosphere",
				atmosphereUid: 4,
				duration: 10,
			},
		],
		undefined,
		({ state }) => {
			assert.equal(state.atmosphereBySpace, undefined);
			assert.equal(state.currentSpace, 1);
			assert.equal(state.previousSpace, 2);
		},
	);
	add(
		"atmosphere-fractional-retarget-and-origin-pinned-before-navigation",
		[
			{
				type: "atmosphere",
				atmosphereUid: 5,
				duration: 0.3,
			},
			{
				type: "space",
				space: {
					type: "space",
					spaceUid: 8,
				},
			},
			{
				type: "atmosphere",
				atmosphereUid: 6,
				duration: 0.7,
			},
		],
		[
			stepFn(advanceFn(3)),
		],
		({ state }) => {
			assert.deepEqual(state.atmosphereBySpace, {
				1: {
					atmosphereUid: 6,
					transition: {
						fromAtmosphereUid: 5,
						duration: 0.7,
						elapsed: 0.15,
					},
				},
			});
			assert.equal(state.currentSpace, 2);
			assert.equal(state.previousSpace, 1);
		},
	);
	add(
		"global-navigation-and-exact-previous",
		[
			{
				type: "space",
				space: {
					type: "space",
					spaceUid: 8,
				},
			},
			{
				type: "space",
				space: "previous",
			},
		],
		undefined,
		({ state }) => {
			assert.equal(state.currentSpace, 2);
			assert.equal(state.previousSpace, 1);
			assert.equal(state.spaces.length, 2);
		},
	);
	add(
		"lazy-owned-room-first-resolution-then-existing-pair",
		[
			{
				type: "space",
				space: {
					type: "inventory",
					spaceUid: 9,
				},
			},
		],
		[
			stepFn(startFn(3, 1000)),
			stepFn(advanceFn(1)),
		],
		({ state }) => {
			const owned = state.spaces.filter(({ ownerId }) => ownerId === 3);
			assert.deepEqual(owned, [
				{
					id: 9,
					ownerId: 3,
					creatingDef: 9,
					activeDef: 9,
				},
			]);
			assert.equal(state.currentSpace, 9);
			assert.equal(state.items.filter(({ location }) => location.space === 9).length, 2);
			assert.deepEqual(state.items.find(({ itemUid }) => itemUid === 13)?.schedule, {
				14: {
					remainingMs: 900,
				},
			});
		},
	);
	add(
		"positioned-newborn-initializes-board-only-after-parent-cohort",
		[
			{
				type: "item",
				subject: "item",
				itemUid: 13,
				quantity: {
					min: 1,
					max: 1,
				},
				placement: "drop",
				target: {
					type: "position",
					spaceUid: 8,
					x: 1,
					y: 0,
				},
			},
		],
		[
			stepFn(advanceFn(2)),
		],
		({ state }) => {
			const newborn = state.items.find(({ itemUid }) => itemUid === 13);
			assert.ok(newborn);
			assert.deepEqual(newborn.location, {
				space: 2,
				position: {
					x: 1,
					y: 0,
				},
			});
			assert.deepEqual(newborn.schedule, {
				14: {
					remainingMs: 800,
				},
			});
			assert.equal(state.currentSpace, 1);
			assert.equal(state.jobs[0]?.remainingMs, 300);
		},
	);
	const background = OutcomeFixtureSchema.parse(input);
	addOutcomeLineFn(background, 11, 1000, [
		{
			type: "atmosphere",
			atmosphereUid: 5,
			duration: 0.5,
		},
	]);
	traces.push({
		name: "atmosphere-progress-on-all-initialized-remote-rooms",
		fixture: background,
		steps: [
			stepFn(advanceFn(6)),
			stepFn(startFn(3, 1000)),
			stepFn(startFn(5, 1000)),
			stepFn(advanceFn(1)),
			stepFn(advanceFn(2)),
		],
		assertFinal: ({ state }) => {
			for (const id of [
				1,
				2,
			]) {
				const atmosphere = state.atmosphereBySpace?.[id];
				assert.deepEqual(atmosphere, {
					atmosphereUid: 5,
					transition: {
						fromAtmosphereUid: 4,
						duration: 0.5,
						elapsed: 0.1125,
					},
				});
			}
		},
	});
	const reset = OutcomeFixtureSchema.parse(input);
	traces.push({
		name: "space-reset-preserves-row-creating-binding-and-aborts-paid-occupants",
		fixture: reset,
		assertFinal: ({ state }) => {
			assert.deepEqual(state.spaces, [
				{
					id: 1,
					ownerId: 0,
					creatingDef: 7,
					activeDef: 7,
				},
				{
					id: 2,
					ownerId: 0,
					creatingDef: 8,
					activeDef: 8,
				},
			]);
			assert.deepEqual(
				state.items.map(({ id }) => id),
				[
					3,
				],
			);
			assert.deepEqual(state.jobs, []);
		},
		steps: [
			stepFn({
				op: "studio.resetSpace",
				payload: {
					space: 2,
					spaceUid: 10,
				},
			}),
			stepFn(advanceFn(2)),
			stepFn({
				op: "studio.resetSpace",
				payload: {
					space: 2,
					spaceUid: 8,
				},
			}),
		],
	});
	const nested = OutcomeFixtureSchema.parse(input);
	nested.checkpoint.state.spaces.push(
		{
			id: 8,
			ownerId: 3,
			creatingDef: 9,
			activeDef: 9,
		},
		{
			id: 9,
			ownerId: 10,
			creatingDef: 9,
			activeDef: 9,
		},
	);
	nested.checkpoint.state.items.push(
		{
			id: 10,
			revision: 11,
			itemUid: 11,
			location: {
				space: 8,
				position: {
					x: 0,
					y: 0,
				},
			},
		},
		{
			id: 12,
			revision: 13,
			itemUid: 16,
			location: {
				space: 9,
				position: {
					x: 0,
					y: 0,
				},
			},
		},
	);
	nested.checkpoint.identityCursor = 13;
	nested.checkpoint.state.currentSpace = 9;
	nested.checkpoint.state.previousSpace = 8;
	traces.push({
		name: "recursive-reset-evacuates-current-and-prunes-exact-owned-rooms",
		fixture: nested,
		assertFinal: ({ state }) => {
			assert.equal(state.currentSpace, 1);
			assert.equal(state.previousSpace, undefined);
			assert.equal(
				state.spaces.some(({ ownerId }) => ownerId !== 0),
				false,
			);
			assert.deepEqual(
				state.items.map(({ id }) => id),
				[
					5,
				],
			);
			assert.deepEqual(
				state.jobs.map(({ id, ownerItemId, remainingMs }) => [
					id,
					ownerItemId,
					remainingMs,
				]),
				[
					[
						7,
						5,
						500,
					],
				],
			);
		},
		steps: [
			stepFn({
				op: "studio.resetSpace",
				payload: {
					space: 1,
					spaceUid: 7,
				},
			}),
			stepFn(advanceFn(1)),
		],
	});
	add(
		"late-blocked-space-reset-discarded-with-parent",
		[
			{
				type: "space-reset",
				spaceUid: 7,
			},
			{
				type: "item",
				subject: "item",
				itemUid: 16,
				quantity: {
					min: 100,
					max: 100,
				},
				placement: "drop",
			},
		],
		undefined,
		({ state, random }) => {
			assert.equal(state.currentSpace, 1);
			assert.equal(state.previousSpace, 2);
			assert.deepEqual(state.spaces, [
				{
					id: 1,
					ownerId: 0,
					creatingDef: 7,
					activeDef: 7,
				},
				{
					id: 2,
					ownerId: 0,
					creatingDef: 8,
					activeDef: 8,
				},
			]);
			assert.deepEqual(
				state.items.map(({ id, revision }) => [
					id,
					revision,
				]),
				[
					[
						3,
						4,
					],
					[
						5,
						6,
					],
				],
			);
			assert.equal(state.jobs.find(({ ownerItemId }) => ownerItemId === 3)?.remainingMs, 0);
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
	return yield* runOutcomeTracesFx(traces, bindings);
});
