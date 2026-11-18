import type { ParityBinding } from "./parity-engines";
import assert from "node:assert/strict";
import { Effect } from "effect";
import {
	OutcomeFixtureSchema,
	runOutcomeTracesFx,
	startFn,
	advanceFn,
	stepFn,
	type OutcomeTrace,
} from "./outcome-parity";

export const runAutonomyParityFx = Effect.fn("runAutonomyParityFx")(function* (
	input: unknown,
	intervalInput: unknown,
	bindings: readonly ParityBinding[],
) {
	const fixture = OutcomeFixtureSchema.parse(input);
	const traces: OutcomeTrace[] = [
		{
			name: "all-room-intervals-frozen-gates-and-newborn-next-inner-step",
			fixture,
			steps: [
				stepFn(startFn(5, 15)),
				...Array.from(
					{
						length: 10,
					},
					() => stepFn(advanceFn(1)),
				),
			],
		},
		{
			name: "grouped-inner-steps-share-one-outer-write",
			fixture,
			steps: [
				stepFn(startFn(5, 15)),
				stepFn(advanceFn(10)),
			],
		},
	];
	const ordered = OutcomeFixtureSchema.parse(input);
	const template = ordered.config.items[7];
	assert.ok(template);
	ordered.checkpoint.state.items = [];
	ordered.checkpoint.state.jobs = [];
	ordered.checkpoint.state.spaces = ordered.checkpoint.state.spaces.slice(0, 1);
	const order = [
		2 ** 32 + 17,
		20,
		2,
	];
	for (const [index, id] of order.entries()) {
		const uid = 1000 + index * 2,
			intervalUid = uid + 1;
		ordered.config.items[uid] = {
			uid,
			title: `Clock ${uid}`,
			ui: "detail",
			trigger: "open",
			artwork: template.artwork,
			conditions: [],
			counters: [],
			interval: [
				{
					uid: intervalUid,
					intervalMs: 100,
					type: "sequence",
					outcome: [
						{
							type: "time",
							time: (index + 1) * 10,
						},
					],
				},
			],
		};
		ordered.checkpoint.state.items.push({
			id,
			revision: id + 1,
			itemUid: uid,
			location: {
				space: 1,
				position: {
					x: index,
					y: 0,
				},
			},
			schedule: {
				[intervalUid]: {
					remainingMs: 100,
				},
			},
		});
	}
	ordered.checkpoint.identityCursor = 2 ** 32 + 18;
	traces.push({
		name: "numeric-safe53-item-order-independent-of-canonical-array-order",
		fixture: ordered,
		steps: [
			stepFn(advanceFn(1)),
		],
		assertFinal: ({ state }) => assert.equal(state.time, 10),
	});
	// Jobs use the same numeric order as Intervals, independently of physical array order.
	const jobs = OutcomeFixtureSchema.parse(input);
	jobs.checkpoint.state.jobs = [];
	for (const [index, item] of jobs.checkpoint.state.items
		.filter(({ itemUid }) => itemUid === 7)
		.entries()) {
		const uid = 2000 + index;
		const definition = jobs.config.items[item.itemUid];
		assert.ok(definition);
		definition.production ??= {
			lines: [],
		};
		definition.production.lines.push({
			uid,
			title: "Assign clock",
			runtimeMs: 0,
			input: [],
			ui: "default",
			outcome: {
				type: "sequence",
				outcome: [
					{
						type: "time",
						time: 100 + index,
					},
				],
			},
		});
		jobs.checkpoint.state.jobs.push({
			id: 100 - index,
			ownerItemId: item.id,
			productionUid: uid,
			durationMs: 0,
			remainingMs: 0,
		});
	}
	jobs.checkpoint.identityCursor = 100;
	traces.push({
		name: "numeric-ready-job-order-and-interval-phase",
		fixture: jobs,
		steps: [
			stepFn(advanceFn(1)),
			stepFn(advanceFn(1)),
		],
	});
	const replaced = OutcomeFixtureSchema.parse(input);
	const actor = replaced.config.items[7];
	assert.ok(actor?.interval?.[0] && actor.interval[1]);
	actor.interval = [
		{
			uid: 9,
			intervalMs: 100,
			type: "sequence",
			outcome: [
				{
					type: "replace",
					itemUid: 7,
				},
			],
		},
		{
			uid: 10,
			intervalMs: 100,
			type: "sequence",
			outcome: [
				{
					type: "counter",
					counterUid: 2,
					delta: 100,
				},
			],
		},
	];
	for (const item of replaced.checkpoint.state.items)
		if (item.itemUid === 7)
			item.schedule = {
				9: {
					remainingMs: 100,
				},
				10: {
					remainingMs: 100,
				},
			};
	traces.push({
		name: "fresh-equal-interval-map-earns-no-predecessor-clock-or-tail",
		fixture: replaced,
		steps: [
			stepFn(advanceFn(1)),
			stepFn(advanceFn(1)),
		],
		assertFinal: (checkpoint) => {
			for (const item of checkpoint.state.items.filter(({ itemUid }) => itemUid === 7))
				assert.equal(item.counters?.[2]?.value, 0);
		},
	});
	const intervals = OutcomeFixtureSchema.parse(intervalInput);
	traces.push({
		name: "interval-sibling-clocks-busy-and-newborn-receipts",
		fixture: intervals,
		steps: [
			stepFn(startFn(3, 11)),
			stepFn(advanceFn(1)),
			stepFn(advanceFn(2)),
			stepFn(advanceFn(7)),
		],
	});
	return yield* runOutcomeTracesFx(traces, bindings);
});
