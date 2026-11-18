import type { ParityBinding } from "./parity-engines";
import assert from "node:assert/strict";
import { Effect } from "effect";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import {
	OutcomeFixtureSchema,
	addOutcomeLineFn,
	advanceFn,
	runOutcomeTracesFx,
	startFn,
	stepFn,
	type OutcomeTrace,
} from "./outcome-parity";

export const runRemainingParityFx = Effect.fn("runRemainingParityFx")(function* (
	orderInput: unknown,
	lifecycleInput: unknown,
	materialInput: unknown,
	bindings: readonly ParityBinding[],
) {
	const traces: OutcomeTrace[] = [];
	const add = (
		input: unknown,
		name: string,
		itemUid: number,
		ownerId: number,
		outcomes: OutcomeSchema.Type[],
		steps = 2,
		assertFinal?: OutcomeTrace["assertFinal"],
	) => {
		const fixture = OutcomeFixtureSchema.parse(input);
		addOutcomeLineFn(fixture, itemUid, 1000, outcomes);
		traces.push({
			name,
			fixture,
			assertFinal,
			steps: [
				stepFn(startFn(ownerId, 1000)),
				...Array.from(
					{
						length: steps,
					},
					() => stepFn(advanceFn(1)),
				),
			],
		});
		return fixture;
	};
	const order = {
		type: "order",
		target: {
			type: "query",
			itemUid: 7,
			distance: "any",
		},
		productionUid: 10,
	} as const;
	const orders = add(
		orderInput,
		"order-captured-candidates-gates-and-live-payment",
		6,
		8,
		[
			{
				type: "item",
				subject: "item",
				itemUid: 7,
				quantity: {
					min: 1,
					max: 1,
				},
				placement: "drop",
				target: {
					type: "position",
					spaceUid: 5,
					x: 0,
					y: 1,
				},
			},
			{
				type: "time",
				time: 900,
			},
			order,
			order,
		],
		undefined,
		({ state }) => {
			assert.equal(state.time, 900.0375);
			for (const id of [
				2,
				4,
			]) {
				const target = state.items.find((item) => item.id === id);
				assert.equal(target?.counters?.[1]?.value, 1);
				assert.equal(target?.counters?.[2]?.value, 1);
			}
			assert.equal(state.items.find(({ id }) => id === 6)?.counters?.[1]?.value, 2);
			const newborn = state.items.find(({ id }) => id === 16);
			assert.equal(newborn?.counters?.[1]?.value, 2);
			assert.equal(newborn?.counters?.[2]?.value, 0);
			assert.equal(
				state.items.some(({ itemUid }) => itemUid === 12),
				false,
			);
		},
	);
	const ready = orders.config.items[7]?.conditions[0]?.root;
	if (ready?.type === "group")
		for (const rule of ready.children) if (rule.type === "time") rule.max = 720.1;
	for (const [index, y] of [
		1,
		2,
	].entries())
		orders.checkpoint.state.items.push({
			id: 11 + index * 2,
			revision: 12 + index * 2,
			itemUid: 12,
			location: {
				space: 1,
				position: {
					x: 4,
					y,
				},
			},
		});
	orders.checkpoint.identityCursor = 14;
	add(
		orderInput,
		"order-empty-capture-discards-earlier-effects-and-retries",
		6,
		8,
		[
			{
				type: "counter",
				counterUid: 1,
				delta: -1,
			},
			{
				...order,
				target: {
					type: "query",
					itemUid: 7,
					distance: "self",
				},
			},
		],
		undefined,
		({ state }) => {
			assert.equal(state.items.find(({ id }) => id === 8)?.counters?.[1]?.value, 3);
			assert.equal(state.items.find(({ id }) => id === 8)?.revision, 9);
			assert.equal(state.jobs.find(({ ownerItemId }) => ownerItemId === 8)?.remainingMs, 0);
			assert.equal(state.items.length, 4);
		},
	);
	add(
		orderInput,
		"self-order-new-paid-work-waits-for-next-inner-step",
		6,
		8,
		[
			{
				type: "order",
				target: {
					type: "self",
				},
				productionUid: 1000,
			},
		],
		3,
		({ state, identityCursor }) => {
			assert.deepEqual(state.jobs, [
				{
					id: 14,
					ownerItemId: 8,
					productionUid: 1000,
					durationMs: 0,
					remainingMs: 0,
				},
			]);
			assert.equal(identityCursor, 14);
		},
	);
	const playlist = add(
		orderInput,
		"persistent-playlist-and-explicit-silence",
		6,
		8,
		[
			{
				type: "playlist",
				playlistUid: 2000,
			},
			{
				type: "playlist",
				playlistUid: 2001,
			},
		],
		undefined,
		({ state }) => {
			assert.equal(state.currentPlaylistUid, 2001);
		},
	);
	playlist.config.music = {
		playlists: {
			2000: {
				title: "Background",
				tracks: [],
			},
			2001: {
				title: "Silence",
				tracks: [],
			},
		},
	};
	add(
		lifecycleInput,
		"move-contact-author-subject-and-captured-facts",
		6,
		7,
		[
			{
				type: "time",
				time: 800,
			},
			{
				type: "move",
				target: {
					type: "item",
					itemUid: 14,
				},
			},
		],
		undefined,
		({ state }) => {
			assert.equal(state.items.find(({ id }) => id === 7)?.counters?.[1]?.value, 3);
			assert.equal(state.items.find(({ id }) => id === 11)?.counters?.[1]?.value, 2);
			assert.equal(state.time, 900.0375);
			assert.equal(state.currentSpace, 2);
			assert.deepEqual(state.items.find(({ id }) => id === 7)?.schedule, {
				10: {
					remainingMs: 937,
				},
			});
		},
	);
	add(
		lifecycleInput,
		"replacement-retains-exact-old-self-and-evacuates-owned-subtree",
		6,
		7,
		[
			{
				type: "replace",
				itemUid: 6,
			},
			{
				type: "counter",
				counterUid: 1,
				delta: -3,
			},
			{
				type: "order",
				target: {
					type: "self",
				},
				productionUid: 12,
			},
			{
				type: "time",
				time: 850,
			},
		],
		undefined,
		({ state }) => {
			assert.equal(
				state.items.some(({ id }) => id === 7 || id === 3),
				false,
			);
			const successor = state.items.find(({ itemUid }) => itemUid === 6);
			assert.ok(successor);
			assert.equal(successor.counters?.[1]?.value, 4);
			assert.deepEqual(successor.schedule, {
				10: {
					remainingMs: 900,
				},
			});
			assert.equal(state.currentSpace, 1);
			assert.equal(state.spaces.length, 1);
			assert.deepEqual(
				state.jobs.map(({ ownerItemId }) => ownerItemId),
				[
					11,
				],
			);
			assert.equal(state.time, 850.0375);
		},
	);
	const transfer = add(
		lifecycleInput,
		"explicit-counter-transfer-preserves-pre-removal-value-and-bounds",
		6,
		7,
		[
			{
				type: "counter-transfer",
				counterUid: 1,
			},
			{
				type: "counter",
				counterUid: 1,
				delta: -1,
			},
			{
				type: "replace",
				itemUid: 18,
			},
			{
				type: "replace",
				itemUid: 6,
			},
			{
				type: "counter-transfer",
				counterUid: 1,
			},
			{
				type: "counter",
				counterUid: 1,
				delta: 99,
			},
		],
		undefined,
		({ state }) => {
			assert.equal(
				state.items.some(({ id }) => id === 7),
				false,
			);
			const successor = state.items.find(({ id }) => id === 17);
			assert.equal(successor?.itemUid, 18);
			assert.deepEqual(successor?.counters?.[1], {
				min: 0,
				max: 80,
				value: 3,
			});
			assert.equal(state.spaces.length, 1);
			assert.equal(state.currentSpace, 1);
		},
	);
	const source = transfer.checkpoint.state.items.find(({ id }) => id === 7);
	assert.ok(source?.counters?.[1]);
	source.counters[1].max = 80;
	add(
		lifecycleInput,
		"remove-busy-owner-publishes-terminal-snapshot-and-aborts-work",
		6,
		7,
		[
			{
				type: "remove",
			},
		],
		undefined,
		({ state }) => {
			assert.equal(
				state.items.some(({ id }) => id === 7 || id === 3),
				false,
			);
			assert.deepEqual(state.spaces, [
				{
					id: 1,
					ownerId: 0,
					creatingDef: 4,
					activeDef: 4,
				},
			]);
			assert.deepEqual(
				state.jobs.map(({ ownerItemId }) => ownerItemId),
				[
					11,
				],
			);
			assert.equal(state.currentSpace, 1);
		},
	);
	const absent = add(
		lifecycleInput,
		"numeric-counter-absence-disables-or-not-before-soft-effects",
		6,
		7,
		[
			{
				type: "counter",
				counterUid: 2000,
				delta: 1,
				available: 2001,
			},
			{
				type: "time",
				time: 900,
				available: 2001,
			},
		],
		undefined,
		({ state }) => {
			assert.equal(state.items.find(({ id }) => id === 7)?.revision, 8);
			assert.equal(state.items.find(({ id }) => id === 7)?.counters?.[1]?.value, 4);
			assert.equal(state.items.find(({ id }) => id === 7)?.counters?.[2000], undefined);
			assert.equal(state.time, 720.075);
			assert.equal(state.currentSpace, 2);
		},
	);
	absent.config.counters.push({
		uid: 2000,
		title: "Absent",
	});
	const owner = absent.config.items[6];
	assert.ok(owner);
	owner.conditions.push(
		ConditionSchema.parse({
			uid: 2001,
			title: "Absent preflight",
			root: {
				type: "group",
				uid: 2002,
				title: "Or",
				operator: "or",
				not: true,
				children: [
					{
						type: "time",
						min: 0,
						max: 1439.9999,
					},
					{
						type: "counter",
						counterUid: 2000,
						min: 0,
						hint: "Missing",
					},
				],
			},
		}),
	);
	const material = OutcomeFixtureSchema.parse(materialInput);
	traces.push({
		name: "chebyshev-row-column-numeric-material-preference-and-owned-room-cleanup",
		fixture: material,
		assertFinal: ({ state }) => {
			assert.deepEqual(
				state.items.map(({ id }) => id),
				[
					9,
					5,
				],
			);
			assert.deepEqual(state.spaces, [
				{
					id: 1,
					ownerId: 0,
					creatingDef: 3,
					activeDef: 3,
				},
			]);
			assert.deepEqual(state.jobs, []);
		},
		steps: [
			stepFn(startFn(9, 6)),
			stepFn(advanceFn(1)),
		],
	});
	const large = OutcomeFixtureSchema.parse(materialInput);
	const line = large.config.items[5]?.production?.lines[0];
	assert.ok(line?.input[0]);
	line.input[0].quantity = 2 ** 32;
	traces.push({
		name: "large-material-request-is-ordinary-atomic-refusal",
		fixture: large,
		assertFinal: ({ state, random, identityCursor }) => {
			assert.deepEqual(
				state.items.map(({ id }) => id),
				[
					9,
					3,
					5,
					7,
				],
			);
			assert.equal(state.spaces.length, 2);
			assert.deepEqual(state.jobs, []);
			assert.equal(identityCursor, 10);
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
			stepFn(startFn(9, 6), "LineRunUnavailableError"),
			stepFn(advanceFn(1)),
		],
	});
	return yield* runOutcomeTracesFx(traces, bindings);
});
