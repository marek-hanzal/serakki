import assert from "node:assert/strict";
import { Effect } from "effect";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { z } from "zod";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { readTileLightingFx } from "~/lighting/fx/readTileLightingFx";
import {
	OutcomeFixtureSchema,
	addOutcomeLineFn,
	advanceFn,
	runOutcomeTracesFx,
	startFn,
	type OutcomeFixture,
	type OutcomeTrace,
} from "./outcomes-shadow";

const home = '["global","home"]';
const inventory = '["inventory","controller","room"]';
const mark = {
	type: "counter",
	counterUid: "marks",
	delta: 1,
} as const satisfies OutcomeSchema.Type;

const addGateFn = (
	fixture: OutcomeFixture,
	itemUid: string,
	uid: string,
	root: z.input<ConditionSchema>["root"],
	outcomes: readonly OutcomeSchema.Type[],
) => {
	const item = fixture.config.items[itemUid];
	assert.ok(item);
	const conditionUid = `gate:${uid}`;
	item.conditions.push(
		ConditionSchema.parse({
			uid: conditionUid,
			title: uid,
			root,
		}),
	);
	addOutcomeLineFn(fixture, itemUid, uid, outcomes);
	const line = item.production?.lines.at(-1);
	assert.ok(line);
	line.available = conditionUid;
	return line;
};

/** The numeric boundary is derived from the actual TS owner, then authored unchanged. */
const sampleFixtureFx = Effect.fn("sampleConditionFixtureFx")(function* (fixture: OutcomeFixture) {
	const config = prepareGameConfigFn(fixture.config);
	const currentPreferences = {
		simpleMode: false,
		cheats: false,
	};
	const initialRuntime = yield* fromStateFx({
		state: fixture.state,
	}).pipe(
		Effect.provide(
			GameRuntimeLayerFx({
				config,
				cheatsEnabledFx: Effect.sync(() => currentPreferences.cheats),
			}),
		),
	);
	const observer = fixture.state.items.find((item) => item.id === "observer");
	assert.ok(observer);
	return yield* readTileLightingFx(observer.location).pipe(
		Effect.provide(
			GameRuntimeLayerFx({
				config,
				initialRuntime,
				cheatsEnabledFx: Effect.sync(() => currentPreferences.cheats),
			}),
		),
	);
});

export const runConditionsShadowFx = Effect.fn("runConditionsShadowFx")(function* (
	orderInput: unknown,
	lightingInput: unknown,
) {
	const spatial = OutcomeFixtureSchema.parse(orderInput);
	const controller = spatial.config.items.controller;
	const machine = spatial.config.items.machine;
	const template = spatial.config.spaces[0];
	const owner = spatial.state.items.find((item) => item.id === "controller");
	assert.ok(controller && machine && template && owner);
	machine.groups = [
		"ore",
	];
	spatial.config.spaces.push({
		...structuredClone(template),
		uid: "room",
		title: "Room",
		width: 2,
		height: 1,
		board: [],
	});
	owner.inventories = {
		room: inventory,
	};
	spatial.state.spaceUidByInstance[inventory] = "room";
	spatial.state.currentSpace = inventory;
	spatial.state.previousSpace = home;
	spatial.state.items.push({
		id: "inside",
		itemUid: "machine",
		location: {
			space: inventory,
			position: {
				x: 0,
				y: 0,
			},
		},
		counters: {
			charge: {
				value: 2,
				min: 0,
				max: 10,
			},
			marks: {
				value: 0,
				min: 0,
				max: 10,
			},
		},
	});
	const crowd = {
		type: "group",
		uid: "crowd",
		title: "Pinned population",
		operator: "and",
		children: [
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
				type: "range",
				query: {
					selector: {
						type: "item",
						itemUid: "machine",
					},
					distance: "close",
				},
				min: 1,
				max: 1,
			},
			{
				type: "range",
				query: {
					selector: {
						type: "item",
						itemUid: "machine",
					},
					distance: "far",
				},
				min: 3,
				max: 3,
			},
			{
				type: "range",
				query: {
					selector: {
						type: "group",
						group: "ore",
					},
					distance: "spaces",
				},
				min: 4,
				max: 4,
			},
			{
				type: "range",
				query: {
					selector: {
						type: "any",
					},
					distance: "spaces",
				},
				max: 4_294_967_296,
			},
			{
				type: "pattern",
				cells: [
					{
						dx: 1,
						dy: 0,
						expect: {
							type: "item",
							itemUid: "machine",
						},
					},
					{
						dx: -1,
						dy: 0,
						expect: "empty",
					},
					{
						dx: 1,
						dy: 1,
						expect: "empty",
					},
				],
			},
			{
				type: "in-space",
				spaceUid: "home",
			},
		],
	} satisfies z.input<ConditionSchema>["root"];
	addGateFn(spatial, "controller", "observe", structuredClone(crowd), [
		{
			type: "counter",
			counterUid: "charge",
			delta: 0.2,
		},
	]);

	addGateFn(
		spatial,
		"controller",
		"denied",
		{
			...structuredClone(crowd),
			uid: "denied",
			not: true,
		},
		[],
	);

	const captured = structuredClone(spatial);
	captured.state.currentSpace = home;
	const capturedMachine = captured.config.items.machine;
	assert.ok(capturedMachine);
	const capturedLine = addGateFn(
		captured,
		"machine",
		"captured-payment",
		{
			type: "group",
			uid: "captured",
			title: "Captured facts",
			operator: "and",
			children: [
				{
					type: "range",
					query: {
						selector: {
							type: "item",
							itemUid: "stock",
						},
						distance: "spaces",
					},
					max: 0,
				},
				{
					type: "time",
					min: 720,
					max: 720.1,
				},
			],
		},
		[
			{
				type: "counter",
				counterUid: "charge",
				delta: -1,
			},
			mark,
		],
	);
	capturedLine.input = [
		{
			type: "materials",
			query: {
				selector: {
					type: "item",
					itemUid: "stock",
				},
				distance: "any",
			},
			quantity: 1,
		},
	];
	addOutcomeLineFn(captured, "controller", "dispatch", [
		{
			type: "item",
			subject: "item",
			itemUid: "stock",
			quantity: {
				min: 1,
				max: 1,
			},
			placement: "drop",
			target: {
				type: "position",
				spaceUid: "home",
				x: 1,
				y: 1,
			},
		},
		{
			type: "time",
			time: 900,
		},
		{
			type: "order",
			target: {
				type: "query",
				itemUid: "machine",
				distance: "any",
			},
			productionUid: "captured-payment",
		},
	]);

	const born = structuredClone(spatial);
	born.config.spaces.push({
		...structuredClone(template),
		uid: "new-room",
		title: "New room",
		width: 3,
		height: 1,
		board: [
			{
				itemUid: "machine",
				x: 1,
				y: 0,
			},
		],
	});
	const stock = born.config.items.stock;
	assert.ok(stock);
	stock.counters = [
		{
			uid: "marks",
			initial: 0,
			min: 0,
			max: 100,
		},
	];
	stock.interactions = [
		{
			uid: "newborn",
			on: "apply",
			selector: {
				type: "item",
				itemUid: "machine",
			},
			dragged: {
				type: "sequence",
				outcome: [
					mark,
				],
			},
		},
	];
	addOutcomeLineFn(born, "controller", "birth", [
		{
			type: "item",
			subject: "item",
			itemUid: "stock",
			quantity: {
				min: 1,
				max: 1,
			},
			placement: "drop",
			target: {
				type: "position",
				spaceUid: "new-room",
				x: 1,
				y: 0,
			},
		},
	]);

	const invalid = structuredClone(spatial);
	const invalidLine = addGateFn(
		invalid,
		"controller",
		"invalid-later-reference",
		{
			type: "group",
			uid: "invalid",
			title: "Admission before short circuit",
			operator: "or",
			children: [
				{
					type: "time",
					min: 0,
					max: 1439,
				},
				{
					type: "range",
					query: {
						selector: {
							type: "item",
							itemUid: "missing",
						},
						distance: "any",
					},
					min: 1,
				},
			],
		},
		[],
	);
	const invalidOwner = invalid.config.items.controller;
	assert.ok(invalidOwner && invalidLine.available);
	invalidOwner.conditions.push(
		ConditionSchema.parse({
			uid: "start-false",
			title: "Start false",
			root: {
				type: "counter",
				counterUid: "charge",
				min: 10,
			},
		}),
	);
	invalidLine.runWhile = invalidLine.available;
	invalidLine.available = "start-false";

	const work = structuredClone(spatial);
	work.state.currentSpace = home;
	const workOwner = work.config.items.controller;
	assert.ok(workOwner);
	workOwner.conditions.push(
		ConditionSchema.parse({
			uid: "work-hours",
			title: "Work hours",
			root: {
				type: "time",
				min: 720,
				max: 721,
			},
		}),
	);
	const workLine = addGateFn(
		work,
		"controller",
		"work",
		{
			type: "counter",
			counterUid: "charge",
			min: 3,
			max: 3,
		},
		[
			{
				type: "counter",
				counterUid: "charge",
				delta: -1,
			},
			{
				type: "counter",
				counterUid: "charge",
				delta: 2,
			},
		],
	);
	workLine.runWhile = "work-hours";
	// Clock changes are Jobs too; retain work across the Tick that closes Run while.
	workLine.runtimeMs = 300;

	addOutcomeLineFn(work, "machine", "night-clock", [
		{
			type: "time",
			time: 900,
		},
	]);
	addOutcomeLineFn(work, "machine", "day-clock", [
		{
			type: "time",
			time: 720,
		},
	]);

	const numeric = OutcomeFixtureSchema.parse(lightingInput);
	const source = numeric.config.items.red?.lighting?.source;
	assert.ok(source);
	source.color = "#141EDC";
	const sample = yield* sampleFixtureFx(numeric);
	addGateFn(
		numeric,
		"observer",
		"exact-lux",
		{
			type: "illumination",
			min: sample.illuminance,
			max: sample.illuminance,
		},
		[
			mark,
		],
	);
	// A raw five-decimal duration makes the signed opening exactly -2.5 clock units.
	// JS rounds toward +infinity; rounding away from zero incorrectly refuses this start.
	// The 0.3 gate separates the correct 3/7 white residual from the wrong 1/7.
	const fractional = OutcomeFixtureSchema.parse(lightingInput);
	const fractionalCycle = fractional.config.atmospheres.find(({ uid }) => uid === "cycle");
	assert.ok(fractionalCycle);
	const [edge, previous] = fractionalCycle.lighting.phases;
	assert.ok(edge && previous);
	fractionalCycle.lighting.phases = [
		{
			...structuredClone(edge),
			time: 0.0001,
			blend: {
				duration: 0.00035,
			},
			frame: {
				...structuredClone(edge.frame),
				board: {
					color: "#000000",
					intensity: 1,
				},
			},
		},
		{
			...structuredClone(previous),
			time: 720,
			blend: {
				duration: 0,
			},
			frame: {
				...structuredClone(previous.frame),
				board: {
					color: "#FFFFFF",
					intensity: 1,
				},
			},
		},
	];
	fractional.state.time = 0;
	fractional.state.items = fractional.state.items.filter(({ id }) => id === "observer");
	fractional.state.atmosphereBySpace = {
		[home]: {
			atmosphereUid: "cycle",
		},
	};
	const fractionalSample = yield* sampleFixtureFx(fractional);
	assert.ok(fractionalSample.illuminance > 0.3);
	addGateFn(
		fractional,
		"observer",
		"fractional-opening",
		{
			type: "illumination",
			min: 0.3,
		},
		[
			mark,
		],
	);
	addGateFn(
		numeric,
		"observer",
		"higher-lux",
		{
			type: "illumination",
			min: sample.illuminance + Number.EPSILON,
		},
		[
			mark,
		],
	);
	const phases = OutcomeFixtureSchema.parse(lightingInput);
	for (const [uid, atmosphereUid, phaseUid] of [
		[
			"noon",
			"cycle",
			"noon",
		],
		[
			"night",
			"cycle",
			"night",
		],
		[
			"evening",
			"cycle",
			"evening",
		],
		[
			"blue-phase",
			"blue",
			"all-blue",
		],
	] as const)
		addGateFn(
			phases,
			"observer",
			uid,
			{
				type: "atmosphere-phase",
				space: {
					type: "origin",
				},
				atmosphereUid,
				phaseUid,
			},
			[
				mark,
			],
		);
	addGateFn(
		phases,
		"observer",
		"global-night",
		{
			type: "atmosphere-phase",
			space: {
				type: "space",
				spaceUid: "cycle-room",
			},
			atmosphereUid: "cycle",
			phaseUid: "night",
		},
		[
			mark,
		],
	);
	addOutcomeLineFn(phases, "observer", "cycle", [
		{
			type: "atmosphere",
			atmosphereUid: "cycle",
			duration: 0,
		},
		{
			type: "time",
			time: 720,
		},
	]);
	for (const time of [
		690,
		720,
		1080,
		1409.9,
		0.1,
	])
		addOutcomeLineFn(phases, "observer", `clock:${time}`, [
			{
				type: "time",
				time,
			},
		]);
	addOutcomeLineFn(phases, "observer", "blue-handoff", [
		{
			type: "atmosphere",
			atmosphereUid: "blue",
			duration: 0.07501,
		},
		// This leaf stays gated by the pre-Outcome source; only the next operation sees blue.
		{
			...mark,
			available: "gate:blue-phase",
		},
	]);
	addOutcomeLineFn(phases, "observer", "initialize-global", [
		{
			type: "space",
			space: {
				type: "space",
				spaceUid: "cycle-room",
			},
		},
	]);

	const only = OutcomeFixtureSchema.parse(lightingInput);
	only.config.atmospheres.push({
		uid: "empty",
		title: "Empty",
		lighting: {
			shadowCapacity: 1,
			phases: [],
		},
	});
	for (const [uid, atmosphereUid, phaseUid, not] of [
		[
			"only-cycle",
			"cycle",
			undefined,
			false,
		],
		[
			"only-empty",
			"empty",
			undefined,
			false,
		],
		[
			"not-cycle",
			"cycle",
			undefined,
			true,
		],
		[
			"invalid-phase",
			"cycle",
			"missing",
			false,
		],
		[
			"invalid-atmosphere",
			"missing",
			undefined,
			false,
		],
	] as const)
		addGateFn(
			only,
			"observer",
			uid,
			{
				type: "atmosphere-phase",
				space: {
					type: "origin",
				},
				atmosphereUid,
				phaseUid,
				not,
			},
			[
				mark,
			],
		);
	addGateFn(
		only,
		"observer",
		"only-global",
		{
			type: "atmosphere-phase",
			space: {
				type: "space",
				spaceUid: "cycle-room",
			},
			atmosphereUid: "cycle",
		},
		[
			mark,
		],
	);
	addGateFn(
		only,
		"observer",
		"invalid-space",
		{
			type: "atmosphere-phase",
			space: {
				type: "space",
				spaceUid: "missing",
			},
			atmosphereUid: "cycle",
		},
		[
			mark,
		],
	);
	addOutcomeLineFn(only, "observer", "set-cycle", [
		{
			type: "atmosphere",
			atmosphereUid: "cycle",
			duration: 0,
		},
		{
			type: "time",
			time: 690,
		},
	]);
	addOutcomeLineFn(only, "observer", "set-empty", [
		{
			type: "atmosphere",
			atmosphereUid: "empty",
			duration: 0.1,
		},
	]);
	const traces: OutcomeTrace[] = [
		{
			name: "atmosphere-only-empty-timeline-blend-handoff-and-invalid-references",
			fixture: only,
			operations: [
				startFn("observer", "set-cycle"),
				advanceFn(1),
				startFn("observer", "only-cycle"),
				advanceFn(1),
				startFn("observer", "only-empty"),
				startFn("observer", "only-global"),
				startFn("observer", "invalid-phase"),
				startFn("observer", "invalid-atmosphere"),
				startFn("observer", "invalid-space"),
				startFn("observer", "set-empty"),
				advanceFn(1),
				startFn("observer", "only-empty"),
				advanceFn(4),
				startFn("observer", "only-empty"),
				advanceFn(1),
				startFn("observer", "not-cycle"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.equal(
					state.items.find((item) => item.id === "observer")?.counters?.marks?.value,
					4,
				);
				assert.equal(state.spaceUidByInstance['["global","cycle-room"]'], undefined);
			},
		},
		{
			name: "fractional-atmosphere-negative-half-opening-admits-production",
			fixture: fractional,
			operations: [
				startFn("observer", "fractional-opening"),
				advanceFn(1),
			],
			assertFinal: (state) =>
				assert.equal(
					state.items.find(({ id }) => id === "observer")?.counters?.marks?.value,
					1,
				),
		},
		{
			name: "spatial-busy-self-global-inventory-and-edge-pattern",
			fixture: spatial,
			operations: [
				startFn("controller", "denied"),
				advanceFn(1),
				startFn("controller", "observe"),
				advanceFn(50),
				startFn("controller", "denied"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.equal(
					state.items.find((item) => item.id === "controller")?.counters?.charge?.value,
					3.2,
				);
				assert.equal(state.currentSpace, inventory);
			},
		},
		{
			name: "spatial-pinned-population-and-clock-with-live-material-payment",
			fixture: captured,
			operations: [
				startFn("controller", "dispatch"),
				advanceFn(2),
			],
			assertFinal: (state) => {
				assert.equal(
					state.items.find((item) => item.id === "a")?.counters?.marks?.value,
					1,
				);
				assert.equal(
					state.items.find((item) => item.id === "a")?.counters?.charge?.value,
					1,
				);
				assert.ok(state.items.every((item) => item.itemUid !== "stock"));
				assert.equal(state.time, 900.0375);
			},
		},
		{
			name: "positioned-newborn-retains-initial-state-and-initializes-board",
			fixture: born,
			operations: [
				startFn("controller", "birth"),
				advanceFn(50),
			],
			assertFinal: (state) => {
				const newborn = state.items.find((item) => item.itemUid === "stock");
				assert.equal(newborn?.counters?.marks?.value, 0);
				assert.equal(newborn?.interactionSequence, undefined);
				assert.equal(state.spaceUidByInstance['["global","new-room"]'], "new-room");
			},
		},
		{
			name: "run-while-preflight-before-start-refusal-and-boolean-short-circuit",
			fixture: invalid,
			operations: [
				startFn("controller", "invalid-later-reference"),
				advanceFn(1),
				{
					op: "session.preferences",
					payload: {
						simpleMode: false,
						cheats: true,
					},
				},
			],
			assertFinal: (state) => {
				assert.deepEqual(state.items, invalid.state.items);
				assert.equal(state.cheats.everEnabled, true);
			},
		},
		{
			name: "start-only-available-and-live-run-while-pause-resume",
			fixture: work,
			operations: [
				startFn("a", "night-clock"),
				advanceFn(1),
				startFn("controller", "work"),
				advanceFn(1),
				startFn("a", "day-clock"),
				advanceFn(1),
				startFn("controller", "work"),
				advanceFn(1),
				startFn("a", "night-clock"),
				advanceFn(1),
				startFn("a", "day-clock"),
				advanceFn(1),
				startFn("controller", "work"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.equal(
					state.items.find((item) => item.id === "controller")?.counters?.charge?.value,
					4,
				);
				assert.equal(state.jobs.length, 0);
			},
		},
		{
			name: "non-primary-light-inclusive-luminance-boundaries",
			fixture: numeric,
			operations: [
				startFn("observer", "exact-lux"),
				advanceFn(1),
				startFn("observer", "higher-lux"),
				advanceFn(1),
			],
			assertFinal: (state) =>
				assert.equal(
					state.items.find((item) => item.id === "observer")?.counters?.marks?.value,
					1,
				),
		},
		{
			name: "atmosphere-phase-through-blends-midnight-cut-handoff-and-global-lifetime",
			fixture: phases,
			operations: [
				startFn("observer", "cycle"),
				advanceFn(1),
				startFn("observer", "noon"),
				advanceFn(1),
				startFn("observer", "clock:690"),
				advanceFn(1),
				startFn("observer", "night"),
				advanceFn(1),
				startFn("observer", "noon"),
				advanceFn(1),
				startFn("observer", "clock:720"),
				advanceFn(1),
				startFn("observer", "noon"),
				advanceFn(1),
				startFn("observer", "clock:1080"),
				advanceFn(1),
				startFn("observer", "evening"),
				advanceFn(1),
				startFn("observer", "clock:1409.9"),
				advanceFn(1),
				startFn("observer", "evening"),
				advanceFn(1),
				startFn("observer", "night"),
				advanceFn(1),
				startFn("observer", "clock:0.1"),
				advanceFn(1),
				startFn("observer", "night"),
				advanceFn(1),
				startFn("observer", "blue-handoff"),
				advanceFn(1),
				startFn("observer", "blue-phase"),
				advanceFn(2),
				startFn("observer", "blue-phase"),
				advanceFn(1),
				startFn("observer", "blue-phase"),
				advanceFn(1),
				startFn("observer", "global-night"),
				advanceFn(1),
				startFn("observer", "initialize-global"),
				advanceFn(1),
				startFn("observer", "global-night"),
				advanceFn(50),
			],
			assertFinal: (state) => {
				assert.equal(
					state.items.find((item) => item.id === "observer")?.counters?.marks?.value,
					10,
				);
				assert.equal(state.currentSpace, '["global","cycle-room"]');
				assert.equal(state.atmosphereBySpace?.[home]?.transition, undefined);
			},
		},
	];
	return yield* runOutcomeTracesFx(traces);
});
