import assert from "node:assert/strict";
import { Effect } from "effect";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import {
	OutcomeFixtureSchema,
	addOutcomeLineFn,
	advanceFn,
	runOutcomeTracesFx,
	startFn,
	type OutcomeFixture,
	type OutcomeTrace,
} from "./outcomes-shadow";

const home = JSON.stringify([
	"global",
	"home",
]);
const remote = JSON.stringify([
	"global",
	"remote",
]);
const room = JSON.stringify([
	"inventory",
	"owner",
	"room",
]);
const nested = JSON.stringify([
	"inventory",
	"in-room",
	"room",
]);
const dropRoom = JSON.stringify([
	"global",
	"drop-room",
]);

const atmosphereFn = (atmosphereUid: string, duration: number): OutcomeSchema.Type => ({
	type: "atmosphere",
	atmosphereUid,
	duration,
});
const enterInventory = {
	type: "space",
	space: {
		type: "inventory",
		spaceUid: "room",
	},
} as const satisfies OutcomeSchema.Type;

/** An admitted saved tree with independent peer work; the trace must retire only owned rooms. */
const ownedFixtureFn = (source: OutcomeFixture): OutcomeFixture => {
	const fixture = structuredClone(source);
	const owner = fixture.state.items.find((item) => item.id === "owner");
	assert.ok(owner);
	owner.inventories = {
		room,
	};
	fixture.state.spaceUidByInstance[room] = "room";
	fixture.state.spaceUidByInstance[nested] = "room";
	fixture.state.currentSpace = nested;
	fixture.state.previousSpace = remote;
	fixture.state.items.push(
		{
			id: "in-room",
			itemUid: "carrier",
			location: {
				scope: "board",
				space: room,
				position: {
					x: 0,
					y: 0,
				},
			},
			counters: {
				charge: {
					value: 5,
				},
			},
			inventories: {
				room: nested,
			},
		},
		{
			id: "deep-worker",
			itemUid: "seed",
			location: {
				scope: "board",
				space: nested,
				position: {
					x: 0,
					y: 0,
				},
			},
			counters: {
				quality: {
					value: 0.25,
				},
			},
			schedule: {
				phase: {
					remainingMs: 1000,
					pulseSequence: 0,
				},
			},
		},
	);
	fixture.state.jobs.push(
		{
			id: "room-job",
			ownerItemId: "in-room",
			productionUid: "carrier-idle",
			durationMs: 1000,
			remainingMs: 500,
		},
		{
			id: "nested-job",
			ownerItemId: "deep-worker",
			productionUid: "seed-idle",
			durationMs: 1000,
			remainingMs: 700,
		},
	);
	fixture.state.atmosphereBySpace = {
		[home]: {
			atmosphereUid: "warm",
		},
		[remote]: {
			atmosphereUid: "warm",
		},
		[room]: {
			atmosphereUid: "cold",
		},
		[nested]: {
			atmosphereUid: "warm",
		},
	};
	return OutcomeFixtureSchema.parse(fixture);
};

/** Each case runs one evolving pair; final assertions pin behavior beyond mutual agreement. */
export const runSpaceShadowFx = Effect.fn("runSpaceShadowFx")(function* (input: unknown) {
	const source = OutcomeFixtureSchema.parse(input);
	const captured = structuredClone(source);
	const definition = captured.config.spaces.find((space) => space.uid === "room");
	assert.ok(definition);
	captured.config.spaces.push({
		...structuredClone(definition),
		uid: "drop-room",
		title: "Drop room",
		width: 3,
	});
	addOutcomeLineFn(captured, "carrier", "captured-origin", [
		{
			type: "space",
			space: {
				type: "space",
				spaceUid: "remote",
			},
		},
		{
			type: "item",
			subject: "item",
			itemUid: "token",
			quantity: {
				min: 1,
				max: 1,
			},
			placement: "drop",
			destination: {
				type: "space",
				spaceUid: "drop-room",
			},
		},
		atmosphereFn("warm", 0.07501),
	]);

	const fronts = structuredClone(source);
	addOutcomeLineFn(fronts, "carrier", "warm-front", [
		atmosphereFn("warm", 0.07501),
	]);
	addOutcomeLineFn(fronts, "carrier", "same-warm", [
		atmosphereFn("warm", 0),
	]);
	addOutcomeLineFn(fronts, "carrier", "cold-front", [
		atmosphereFn("cold", 0.07501),
	]);

	const background = structuredClone(source);
	background.state.jobs = [];
	addOutcomeLineFn(background, "carrier", "warm-background", [
		atmosphereFn("warm", 10),
		{
			type: "space",
			space: {
				type: "space",
				spaceUid: "remote",
			},
		},
	]);
	addOutcomeLineFn(background, "carrier", "cold-current", [
		atmosphereFn("cold", 10),
	]);
	addOutcomeLineFn(background, "carrier", "assign-clock", [
		{
			type: "time",
			time: 13.0001,
		},
	]);

	const lazy = structuredClone(source);
	addOutcomeLineFn(lazy, "carrier", "lazy-room", [
		enterInventory,
		atmosphereFn("warm", 0),
	]);
	addOutcomeLineFn(lazy, "carrier", "enter-room", [
		enterInventory,
	]);

	const binding = ownedFixtureFn(source);
	// The busy interior Job belongs to the saved tree, but explicit start still requires idle Self.
	binding.state.jobs = binding.state.jobs.filter((job) => job.ownerItemId !== "in-room");
	addOutcomeLineFn(binding, "carrier", "reset-own-room", [
		{
			type: "space-reset",
			spaceUid: "replacement",
		},
		atmosphereFn("warm", 0),
	]);
	addOutcomeLineFn(binding, "carrier", "enter-room", [
		enterInventory,
	]);

	const cleanup = ownedFixtureFn(source);
	addOutcomeLineFn(cleanup, "carrier", "reset-home", [
		{
			type: "space-reset",
			spaceUid: "replacement",
			targetSpaceUid: "home",
		},
	]);

	const blocked = structuredClone(source);
	addOutcomeLineFn(blocked, "carrier", "late-block", [
		atmosphereFn("warm", 1),
		{
			type: "space",
			space: {
				type: "space",
				spaceUid: "room",
			},
		},
		{
			type: "space-reset",
			spaceUid: "replacement",
			targetSpaceUid: "home",
		},
		atmosphereFn("warm", 0.07501),
		{
			type: "item",
			subject: "item",
			itemUid: "token",
			placement: "drop",
			quantity: {
				min: 1,
				max: 1,
			},
		},
	]);
	const paidLine = blocked.config.items.carrier?.production?.lines.find(
		(line) => line.uid === "late-block",
	);
	assert.ok(paidLine);
	paidLine.input = [
		{
			type: "counter",
			counterUid: "charge",
			cost: 1,
		},
	];

	const traces: OutcomeTrace[] = [
		{
			name: "space-captured-origin",
			fixture: captured,
			operations: [
				startFn("owner", "captured-origin"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.equal(state.currentSpace, remote);
				assert.equal(state.atmosphereBySpace?.[home]?.atmosphereUid, "warm");
				assert.equal(state.atmosphereBySpace?.[home]?.transition?.elapsed, 0.0375);
				assert.equal(state.atmosphereBySpace?.[remote], undefined);
				assert.equal(state.spaceUidByInstance[dropRoom], "drop-room");
				assert.deepEqual(
					state.items
						.filter((item) => item.location.space === dropRoom)
						.map((item) => [
							item.itemUid,
							item.location.position.x,
						]),
					[
						[
							"token",
							1,
						],
						[
							"seed",
							0,
						],
						[
							"token",
							2,
						],
					],
				);
				assert.equal(state.atmosphereBySpace?.[dropRoom], undefined);
				const dropped = state.items.find(
					(item) =>
						item.itemUid === "token" &&
						item.location.space === dropRoom &&
						item.location.position.x === 2,
				);
				assert.ok(dropped);
				assert.deepEqual(dropped.location, {
					scope: "board",
					space: dropRoom,
					position: {
						x: 2,
						y: 0,
					},
				});
			},
		},
		{
			name: "atmosphere-same-target",
			fixture: fronts,
			operations: [
				startFn("owner", "warm-front"),
				advanceFn(1),
				startFn("owner", "same-warm"),
				advanceFn(1),
			],
			assertFinal: (state) =>
				assert.deepEqual(state.atmosphereBySpace?.[home], {
					atmosphereUid: "warm",
					transition: {
						fromAtmosphereUid: "clear",
						duration: 0.07501,
						elapsed: 0.075,
					},
				}),
		},
		{
			name: "atmosphere-fractional-retarget",
			fixture: fronts,
			operations: [
				startFn("owner", "warm-front"),
				advanceFn(1),
				startFn("owner", "cold-front"),
				advanceFn(2),
			],
			assertFinal: (state) =>
				assert.deepEqual(state.atmosphereBySpace?.[home], {
					atmosphereUid: "cold",
					transition: {
						fromAtmosphereUid: "warm",
						duration: 0.07501,
						elapsed: 0.075,
					},
				}),
		},
		{
			name: "atmosphere-selected-background",
			fixture: background,
			operations: [
				startFn("owner", "warm-background"),
				advanceFn(1),
				startFn("peer", "cold-current"),
				advanceFn(1),
				startFn("owner", "assign-clock"),
				advanceFn(99),
			],
			assertFinal: (state) => {
				assert.equal(state.currentSpace, remote);
				assert.deepEqual(state.atmosphereBySpace?.[home], {
					atmosphereUid: "warm",
					transition: {
						fromAtmosphereUid: "clear",
						duration: 10,
						elapsed: 0.1125,
					},
				});
				assert.deepEqual(state.atmosphereBySpace?.[remote], {
					atmosphereUid: "cold",
					transition: {
						fromAtmosphereUid: "clear",
						duration: 10,
						elapsed: 3.75,
					},
				});
				// The clock assignment completes on the background owner’s scheduled visit.
				assert.equal(state.time, 16.5626);
			},
		},
		{
			name: "space-lazy-inventory",
			fixture: lazy,
			operations: [
				startFn("owner", "lazy-room"),
				advanceFn(1),
				startFn("owner", "enter-room"),
				advanceFn(50),
			],
			assertFinal: (state) => {
				assert.equal(state.currentSpace, room);
				assert.equal(
					state.items.find((item) => item.id === "owner")?.inventories?.room,
					room,
				);
				assert.deepEqual(
					state.items
						.filter((item) => item.location.space === room)
						.map((item) => [
							item.itemUid,
							item.location.position.x,
						]),
					[
						[
							"token",
							1,
						],
						[
							"seed",
							0,
						],
					],
				);
				assert.deepEqual(state.atmosphereBySpace?.[home], {
					atmosphereUid: "warm",
				});
				assert.equal(state.atmosphereBySpace?.[room], undefined);
				assert.deepEqual(
					state.jobs,
					source.state.jobs.map((job) => ({
						...job,
						remainingMs: job.remainingMs - 100,
					})),
				);
			},
		},
		{
			name: "space-reset-creating-binding",
			fixture: binding,
			operations: [
				startFn("in-room", "reset-own-room"),
				advanceFn(50),
				startFn("owner", "enter-room"),
				advanceFn(50),
			],
			assertFinal: (state) => {
				assert.equal(state.currentSpace, room);
				assert.equal(state.spaceUidByInstance[room], "replacement");
				assert.equal(state.spaceUidByInstance[nested], undefined);
				assert.equal(
					state.items.find((item) => item.id === "owner")?.inventories?.room,
					room,
				);
				assert.deepEqual(
					state.items
						.filter((item) => item.location.space === room)
						.map((item) => item.itemUid),
					[
						"seed",
					],
				);
				assert.deepEqual(state.atmosphereBySpace?.[room], {
					atmosphereUid: "warm",
				});
				assert.deepEqual(
					state.jobs,
					source.state.jobs.map((job) => ({
						...job,
						remainingMs: job.remainingMs - 200,
					})),
				);
			},
		},
		{
			name: "space-recursive-reset-evacuation",
			fixture: cleanup,
			operations: [
				startFn("owner", "reset-home"),
				advanceFn(50),
			],
			assertFinal: (state) => {
				assert.equal(state.currentSpace, home);
				assert.equal(state.previousSpace, remote);
				assert.deepEqual(state.spaceUidByInstance, {
					[home]: "replacement",
					[remote]: "remote",
				});
				assert.deepEqual(
					state.items.map((item) => item.itemUid),
					[
						"carrier",
						"seed",
					],
				);
				assert.deepEqual(
					state.items.find((item) => item.id === "peer"),
					source.state.items.find((item) => item.id === "peer"),
				);
				assert.deepEqual(
					state.jobs,
					source.state.jobs.map((job) => ({
						...job,
						remainingMs: job.remainingMs - 100,
					})),
				);
				assert.deepEqual(state.atmosphereBySpace, {
					[remote]: {
						atmosphereUid: "warm",
					},
				});
			},
		},
		{
			name: "space-late-blocked-reset",
			fixture: blocked,
			operations: [
				startFn("owner", "late-block"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.equal(state.currentSpace, source.state.currentSpace);
				assert.equal(state.previousSpace, source.state.previousSpace);
				assert.deepEqual(state.spaceUidByInstance, source.state.spaceUidByInstance);
				assert.equal(state.atmosphereBySpace, undefined);
				assert.deepEqual(
					state.items.map((item) => item.id),
					[
						"owner",
						"peer",
					],
				);
				assert.equal(
					state.items.find((item) => item.id === "owner")?.counters?.charge?.value,
					4,
				);
				assert.deepEqual(
					state.jobs.find((job) => job.id === "peer-job"),
					source.state.jobs[0],
				);
				const waiting = state.jobs.find((job) => job.ownerItemId === "owner");
				assert.ok(waiting);
				assert.equal(waiting.productionUid, "late-block");
				assert.equal(waiting.remainingMs, 0);
				assert.equal(waiting.durationMs, 0);
			},
		},
	];
	return yield* runOutcomeTracesFx(traces);
});
