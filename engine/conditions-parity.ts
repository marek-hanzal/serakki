import type { ParityBinding } from "./parity-engines";
import assert from "node:assert/strict";
import { Effect } from "effect";
import type { z } from "zod";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import {
	OutcomeFixtureSchema,
	addOutcomeLineFn,
	advanceFn,
	runOutcomeTracesFx,
	startFn,
	stepFn,
	type OutcomeTrace,
} from "./outcome-parity";

export const runConditionsParityFx = Effect.fn("runConditionsParityFx")(function* (
	orderInput: unknown,
	atmosphereInput: unknown,
	bindings: readonly ParityBinding[],
) {
	const traces: OutcomeTrace[] = [];
	const add = (name: string, root: z.input<ConditionSchema>["root"], unavailable = false) => {
		const fixture = OutcomeFixtureSchema.parse(orderInput);
		const item = fixture.config.items[6];
		assert.ok(item);
		item.conditions.push(
			ConditionSchema.parse({
				uid: 1000,
				title: name,
				root,
			}),
		);
		addOutcomeLineFn(fixture, 6, 1002, [
			{
				type: "time",
				time: 900,
			},
			{
				type: "counter",
				counterUid: 1,
				delta: -1,
				available: 1000,
			},
		]);
		const line = item.production?.lines.at(-1);
		assert.ok(line);
		if (unavailable) line.available = 1000;
		traces.push({
			name,
			fixture,
			steps: [
				stepFn(startFn(8, 1002), unavailable ? "LineRunUnavailableError" : undefined),
				stepFn(advanceFn(1)),
				stepFn(advanceFn(1)),
			],
		});
		return fixture;
	};
	add("range-pinned-population-including-busy-self", {
		type: "range",
		query: {
			selector: {
				type: "any",
			},
			distance: "self",
		},
		min: 1,
		max: 1,
	});
	add("range-group-distance-and-edge-pattern", {
		type: "group",
		uid: 1001,
		title: "Spatial",
		operator: "and",
		children: [
			{
				type: "range",
				query: {
					selector: {
						type: "item",
						itemUid: 7,
					},
					distance: "near",
				},
				min: 1,
				max: 3,
			},
			{
				type: "pattern",
				cells: [
					{
						dx: -1,
						dy: 0,
						expect: "empty",
					},
					{
						dx: 1,
						dy: 0,
						expect: {
							type: "item",
							itemUid: 7,
						},
					},
				],
			},
		],
	});
	add("pinned-time-before-live-output-clock", {
		type: "time",
		min: 720,
		max: 720.2,
	});
	const pinnedTrace = traces[traces.length - 1];
	assert.ok(pinnedTrace);
	traces[traces.length - 1] = {
		...pinnedTrace,
		assertFinal: ({ state }) =>
			assert.equal(state.items.find(({ id }) => id === 8)?.counters?.[1]?.value, 2),
	};
	const interior = add("owned-room-origin-busy-self-and-edge-pattern", {
		type: "group",
		uid: 1001,
		title: "Interior",
		operator: "and",
		children: [
			{
				type: "in-space",
				spaceUid: 1003,
			},
			{
				type: "range",
				query: {
					selector: {
						type: "any",
					},
					distance: "self",
				},
				min: 1,
				max: 1,
			},
			{
				type: "pattern",
				cells: [
					{
						dx: -1,
						dy: 0,
						expect: "empty",
					},
				],
			},
		],
	});
	const template = interior.config.spaces[0];
	assert.ok(template);
	interior.config.spaces.push({
		...structuredClone(template),
		uid: 1003,
		title: "Owned",
		width: 2,
		height: 1,
		mask: [],
		board: [],
	});
	interior.checkpoint.state.spaces.push({
		id: 11,
		ownerId: 2,
		creatingDef: 1003,
		activeDef: 1003,
	});
	const interiorOwner = interior.checkpoint.state.items.find(({ id }) => id === 8);
	assert.ok(interiorOwner);
	interiorOwner.location = {
		space: 11,
		position: {
			x: 0,
			y: 0,
		},
	};
	interior.checkpoint.state.currentSpace = 11;
	interior.checkpoint.identityCursor = 11;
	add("in-space-origin-is-independent-of-viewed-space", {
		type: "in-space",
		spaceUid: 5,
	});
	add(
		"nested-not-first-hinted-deciding-witness",
		{
			type: "group",
			uid: 1001,
			title: "And",
			operator: "and",
			not: true,
			children: [
				{
					type: "time",
					min: 0,
					max: 1439.9999,
					hint: "Negated ancestor",
				},
				{
					type: "counter",
					counterUid: 1,
					min: 2,
					hint: "Second",
				},
			],
		},
		true,
	);
	const missing = add(
		"missing-counter-before-boolean-short-circuit",
		{
			type: "group",
			uid: 1001,
			title: "Or",
			operator: "or",
			children: [
				{
					type: "time",
					min: 0,
					max: 1439.9999,
				},
				{
					type: "counter",
					counterUid: 2000,
					min: 1,
					hint: "Missing",
				},
			],
		},
		true,
	);
	missing.config.counters.push({
		uid: 2000,
		title: "Absent",
	});
	const invalid = add(
		"run-while-reference-preflight-before-start-gate",
		{
			type: "time",
			min: 0,
			max: 0,
		},
		true,
	);
	const line = invalid.config.items[6]?.production?.lines.at(-1);
	assert.ok(line);
	line.runWhile = 4000000000;
	traces[traces.length - 1] = {
		...traces[traces.length - 1]!,
		steps: [
			stepFn(startFn(8, 1002), "ConditionEvaluationError"),
		],
	};
	for (const [name, atmosphereUid, phaseUid] of [
		[
			"atmosphere-only-no-timeline",
			3,
			undefined,
		],
		[
			"daily-phase-midnight-origin",
			7,
			9,
		],
		[
			"uninitialized-global-atmosphere-is-false",
			3,
			undefined,
		],
	] as const) {
		const fixture = OutcomeFixtureSchema.parse(atmosphereInput);
		const item = fixture.config.items[14];
		assert.ok(item);
		if (name === "atmosphere-only-no-timeline")
			fixture.config.atmospheres[0]!.lighting.phases = [];
		item.conditions.push(
			ConditionSchema.parse({
				uid: 1000,
				title: name,
				root: {
					type: "atmosphere-phase",
					space: name.startsWith("uninitialized")
						? {
								type: "space",
								spaceUid: 13,
							}
						: {
								type: "origin",
							},
					atmosphereUid,
					...(phaseUid === undefined
						? {}
						: {
								phaseUid,
							}),
				},
			}),
		);
		addOutcomeLineFn(fixture, 14, 1001, [
			{
				type: "counter",
				counterUid: 1,
				delta: 1,
				available: 1000,
			},
			{
				type: "atmosphere",
				atmosphereUid: 7,
				duration: 0.5,
			},
		]);
		traces.push({
			name,
			fixture,
			steps: [
				stepFn(startFn(3, 1001)),
				stepFn(advanceFn(1)),
				stepFn(advanceFn(2)),
				stepFn(startFn(5, 1001)),
				stepFn(advanceFn(1)),
				...(phaseUid === undefined
					? []
					: [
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
									time: 1439.99,
								},
							}),
							stepFn(advanceFn(2)),
							stepFn(startFn(3, 1001)),
							stepFn(advanceFn(1)),
						]),
			],
		});
	}
	return yield* runOutcomeTracesFx(traces, bindings);
});
