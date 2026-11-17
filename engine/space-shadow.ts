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
} from "./outcomes-shadow";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

export const runSpaceShadowFx = Effect.fn("runSpaceShadowFx")(function* (input: unknown) {
	const traces: OutcomeTrace[] = [];
	const add = (
		name: string,
		outcomes: OutcomeSchema.Type[],
		extraSteps: OutcomeTrace["steps"] = [],
	) => {
		const fixture = OutcomeFixtureSchema.parse(input);
		addOutcomeLineFn(fixture, 11, 1000, outcomes);
		traces.push({
			name,
			fixture,
			steps: [
				stepFn(startFn(3, 1000)),
				stepFn(advanceFn(1)),
				...extraSteps,
			],
		});
	};
	add("atmosphere-same-target-is-noop", [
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
	]);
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
	);
	add("global-navigation-and-exact-previous", [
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
	]);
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
				if (atmosphere?.transition !== undefined)
					assert.ok(atmosphere.transition.elapsed > 0);
			}
		},
	});
	const reset = OutcomeFixtureSchema.parse(input);
	traces.push({
		name: "space-reset-preserves-row-creating-binding-and-aborts-paid-occupants",
		fixture: reset,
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
	add("late-blocked-space-reset-discarded-with-parent", [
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
	]);
	return yield* runOutcomeTracesFx(traces);
});
