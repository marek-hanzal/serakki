import assert from "node:assert/strict";
import { Effect } from "effect";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import {
	OutcomeFixtureSchema,
	addOutcomeLineFn,
	advanceFn,
	runOutcomeTracesFx,
	startFn,
	type OutcomeTrace,
} from "./outcomes-shadow";

const machineOrder = {
	type: "order",
	target: {
		type: "query",
		itemUid: "machine",
		distance: "any",
	},
	productionUid: "spend",
} as const satisfies OutcomeSchema.Type;
const targetMove = {
	type: "move",
	target: {
		type: "item",
		itemUid: "target",
	},
} as const satisfies OutcomeSchema.Type;

/** Captured candidates/facts, live payment and identity retirement must compose in Rust. */
export const runRemainingShadowFx = Effect.fn("runRemainingShadowFx")(function* (
	orderInput: unknown,
	lifecycleInput: unknown,
	materialInput: unknown,
) {
	const orders = OutcomeFixtureSchema.parse(orderInput);
	const ready = orders.config.items.machine?.conditions.find(({ uid }) => uid === "ready")?.root;
	assert.ok(ready?.type === "group");
	for (const rule of ready.children) {
		if (rule.type === "time") rule.max = 720.1;
	}
	for (const y of [
		1,
		2,
	]) {
		orders.state.items.push({
			id: `stock:${y}`,
			itemUid: "stock",
			location: {
				space: '["global","home"]',
				position: {
					x: 4,
					y,
				},
			},
		});
	}
	addOutcomeLineFn(orders, "controller", "twice", [
		{
			type: "item",
			subject: "item",
			itemUid: "machine",
			quantity: {
				min: 1,
				max: 1,
			},
			placement: "drop",
			target: {
				type: "position",
				spaceUid: "home",
				x: 0,
				y: 1,
			},
		},
		{
			type: "time",
			time: 900,
		},
		machineOrder,
		machineOrder,
	]);
	const noMatch = OutcomeFixtureSchema.parse(orderInput);
	addOutcomeLineFn(noMatch, "controller", "no-match", [
		{
			type: "counter",
			counterUid: "charge",
			delta: -1,
		},
		{
			...machineOrder,
			target: {
				type: "query",
				itemUid: "machine",
				distance: "self",
			},
		},
	]);
	const cycle = OutcomeFixtureSchema.parse(orderInput);
	addOutcomeLineFn(cycle, "controller", "cycle", [
		{
			type: "order",
			target: {
				type: "self",
			},
			productionUid: "cycle",
		},
	]);
	const playlist = OutcomeFixtureSchema.parse(orderInput);
	playlist.config.music = {
		playlists: {
			quiet: {
				title: "Quiet",
				tracks: [],
			},
			background: {
				title: "Board Ambience",
				tracks: [],
			},
		},
	};
	addOutcomeLineFn(playlist, "controller", "named", [
		{
			type: "playlist",
			playlistUid: "background",
		},
	]);
	addOutcomeLineFn(playlist, "controller", "quiet", [
		{
			type: "playlist",
			playlistUid: "quiet",
		},
	]);

	const contact = OutcomeFixtureSchema.parse(lifecycleInput);
	contact.state.currentSpace = '["global","home"]';
	const oldTime = contact.config.items.source?.conditions.find(
		({ uid }) => uid === "old-time",
	)?.root;
	assert.ok(oldTime?.type === "time");
	oldTime.max = 720.1;
	addOutcomeLineFn(contact, "source", "contact", [
		{
			type: "time",
			time: 800,
		},
		targetMove,
	]);
	const replacement = OutcomeFixtureSchema.parse(lifecycleInput);
	addOutcomeLineFn(replacement, "source", "replace", [
		{
			type: "replace",
			itemUid: "source",
		},
		{
			type: "counter",
			counterUid: "charge",
			delta: -3,
		},
		{
			type: "order",
			target: {
				type: "self",
			},
			productionUid: "source-idle",
		},
		{
			type: "time",
			time: 850,
		},
	]);
	const transferred = OutcomeFixtureSchema.parse(lifecycleInput);
	transferred.state.currentSpace = '["global","home"]';
	const transferSource = transferred.state.items.find(({ id }) => id === "source");
	assert.ok(transferSource?.counters?.charge);
	transferSource.counters.charge.max = 80;
	addOutcomeLineFn(transferred, "source", "transfer", [
		{
			type: "counter-transfer",
			counterUid: "charge",
		},
		{
			type: "counter",
			counterUid: "charge",
			delta: -1,
		},
		{
			type: "replace",
			itemUid: "stock",
		},
		{
			type: "replace",
			itemUid: "source",
		},
		{
			type: "counter-transfer",
			counterUid: "charge",
		},
		{
			type: "counter",
			counterUid: "charge",
			delta: 99,
		},
	]);
	const absence = OutcomeFixtureSchema.parse(lifecycleInput);
	absence.state.currentSpace = '["global","home"]';
	absence.config.counters.push({
		uid: "optional",
		title: "Optional",
	});
	const absenceOwner = absence.config.items.source;
	assert.ok(absenceOwner);
	absenceOwner.conditions.push(
		{
			uid: "numeric-or",
			title: "Numeric OR",
			root: {
				type: "group",
				uid: "numeric-or-root",
				title: "",
				operator: "or",
				not: false,
				children: [
					{
						type: "time",
						min: 0,
						max: 1439,
						not: false,
					},
					{
						type: "counter",
						counterUid: "optional",
						min: 0,
						minInclusive: true,
						maxInclusive: true,
						not: false,
					},
				],
			},
		},
		{
			uid: "numeric-not",
			title: "Numeric NOT",
			root: {
				type: "group",
				uid: "numeric-not-root",
				title: "",
				operator: "and",
				not: true,
				children: [
					{
						type: "counter",
						counterUid: "optional",
						min: 0,
						minInclusive: true,
						maxInclusive: true,
						not: false,
					},
				],
			},
		},
		{
			uid: "presence-not",
			title: "Presence NOT",
			root: {
				type: "has-counter",
				counterUid: "optional",
				not: true,
			},
		},
	);
	for (const uid of [
		"numeric-or",
		"numeric-not",
		"presence-not",
	]) {
		addOutcomeLineFn(absence, "source", uid, [
			{
				type: "counter",
				counterUid: "optional",
				delta: 1,
			},
			{
				type: "counter",
				counterUid: "charge",
				delta: 1,
			},
		]);
		const line = absenceOwner.production?.lines.at(-1);
		assert.ok(line);
		line.available = uid;
	}
	const removal = OutcomeFixtureSchema.parse(lifecycleInput);
	removal.state.currentSpace = '["global","home"]';
	const removeRule = removal.config.items.source?.interactions?.[0];
	assert.ok(removeRule);
	removeRule.receiver = {
		type: "sequence",
		outcome: [
			{
				type: "remove",
			},
		],
	};
	addOutcomeLineFn(removal, "source", "remove-contact", [
		targetMove,
	]);
	const blocked = OutcomeFixtureSchema.parse(lifecycleInput);
	blocked.state.currentSpace = '["global","home"]';
	const blockedRule = blocked.config.items.source?.interactions?.[0];
	assert.ok(blockedRule);
	blockedRule.receiver = {
		type: "sequence",
		outcome: [
			{
				type: "counter",
				counterUid: "charge",
				delta: 3,
			},
			{
				type: "item",
				subject: "item",
				itemUid: "bar",
				quantity: {
					min: 4_294_967_296,
					max: 4_294_967_296,
				},
				placement: "drop",
			},
		],
	};
	addOutcomeLineFn(blocked, "source", "blocked-contact", [
		targetMove,
	]);
	const material = OutcomeFixtureSchema.parse(materialInput);
	const largeMaterial = OutcomeFixtureSchema.parse(materialInput);
	const materialRequirement = largeMaterial.config.items.forge?.production?.lines[0]?.input[0];
	assert.ok(materialRequirement?.type === "materials");
	materialRequirement.quantity = 4_294_967_296;
	const traces = [
		{
			name: "explicit-counter-transfer-carries-live-bounds-without-rebinding-self",
			fixture: transferred,
			operations: [
				startFn("source", "transfer"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				const successor = state.items.find(
					({ id, itemUid }) => itemUid === "stock" && id !== "peer" && id !== "stock",
				);
				assert.deepEqual(successor?.counters?.charge, {
					value: 3,
					min: 0,
					max: 80,
				});
				assert.ok(state.items.every(({ id }) => id !== "source" && id !== "interior"));
			},
		},
		{
			name: "numeric-counter-absence-precedes-or-not-and-soft-effects",
			fixture: absence,
			operations: [
				startFn("source", "numeric-or"),
				startFn("source", "numeric-not"),
				startFn("source", "presence-not"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.equal(
					state.items.find(({ id }) => id === "source")?.counters?.charge?.value,
					5,
				);
				assert.equal(
					state.items.find(({ id }) => id === "source")?.counters?.optional,
					undefined,
				);
				assert.equal(
					state.jobs.some(({ ownerItemId }) => ownerItemId === "source"),
					false,
				);
			},
		},
		{
			name: "order-captured-candidates-and-conditions-live-payment",
			fixture: orders,
			operations: [
				startFn("controller", "twice"),
				advanceFn(2),
			],
			assertFinal: (state) => {
				assert.equal(state.time, 900.0375);
				const selected = state.items.find((item) => item.id === "b");
				assert.equal(selected?.counters?.charge?.value, 1);
				assert.equal(selected?.counters?.marks?.value, 1);
				assert.equal(
					state.items.find((item) => item.id === "a")?.counters?.charge?.value,
					1,
				);
				const newborn = state.items.find(
					(item) =>
						item.itemUid === "machine" &&
						![
							"a",
							"b",
							"c",
						].includes(item.id),
				);
				assert.equal(newborn?.counters?.charge?.value, 2);
				assert.deepEqual(
					state.jobs.map((job) => job.id),
					[
						"c-job",
					],
				);
			},
		},
		{
			name: "order-empty-capture-rolls-back-before-paid-retry",
			fixture: noMatch,
			operations: [
				startFn("controller", "no-match"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.equal(
					state.items.find((item) => item.id === "controller")?.counters?.charge?.value,
					3,
				);
				assert.equal(
					state.jobs.find((job) => job.ownerItemId === "controller")?.remainingMs,
					0,
				);
			},
		},
		{
			name: "self-order-keeps-next-tick-work-outside-current-cohort",
			fixture: cycle,
			operations: [
				startFn("controller", "cycle"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				const ready = state.jobs.filter((job) => job.ownerItemId === "controller");
				assert.equal(ready.length, 1);
				assert.equal(ready[0]?.remainingMs, 0);
				assert.equal(ready[0]?.productionUid, "cycle");
			},
		},
		{
			name: "persistent-playlist-and-silence",
			fixture: playlist,
			operations: [
				startFn("controller", "named"),
				advanceFn(1),
				startFn("controller", "quiet"),
				advanceFn(1),
			],
			assertFinal: (state) => assert.equal(state.currentPlaylistUid, "quiet"),
		},
		{
			name: "move-contact-author-subject-and-ancestor-facts",
			fixture: contact,
			operations: [
				startFn("source", "contact"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				const source = state.items.find((item) => item.id === "source");
				assert.equal(source?.interactionSequence, 10);
				assert.equal(source?.counters?.charge?.value, 3);
				assert.equal(
					state.items.find((item) => item.id === "target")?.counters?.charge?.value,
					5,
				);
				assert.equal(state.time, 900);
			},
		},
		{
			name: "replacement-retains-exact-old-self-and-evacuates-interiors",
			fixture: replacement,
			operations: [
				startFn("source", "replace"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.ok(
					state.items.every((item) => item.id !== "source" && item.id !== "interior"),
				);
				const successor = state.items.find((item) => item.itemUid === "source");
				assert.equal(successor?.counters?.charge?.value, 4);
				assert.equal(successor?.interactionSequence, undefined);
				assert.equal(successor?.inventories, undefined);
				assert.equal(state.currentSpace, '["global","home"]');
				assert.deepEqual(
					state.jobs,
					replacement.state.jobs
						.filter((job) => job.ownerItemId === "target")
						.map((job) => ({
							...job,
							remainingMs: job.remainingMs - 100,
						})),
				);
				assert.equal(state.time, 850);
			},
		},
		{
			name: "explicit-remove-aborts-busy-root-and-publishes-terminal-snapshot",
			fixture: removal,
			operations: [
				startFn("source", "remove-contact"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.ok(state.items.every((item) => item.id !== "target"));
				assert.equal(
					state.items.find((item) => item.id === "source")?.interactionSequence,
					10,
				);
				assert.deepEqual(
					state.jobs.map((job) => job.id),
					[
						"interior-job",
					],
				);
			},
		},
		{
			name: "late-contact-block-discards-both-branches-and-cursor-on-retry",
			fixture: blocked,
			operations: [
				startFn("source", "blocked-contact"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				const source = state.items.find((item) => item.id === "source");
				assert.equal(source?.interactionSequence, 9);
				assert.equal(source?.counters?.charge?.value, 4);
				assert.equal(
					state.items.find((item) => item.id === "target")?.counters?.charge?.value,
					2,
				);
				assert.equal(
					state.jobs.find((job) => job.ownerItemId === "source")?.remainingMs,
					0,
				);
				assert.equal(state.items.length, 5);
				assert.equal(state.time, 720.0375);
			},
		},
		{
			name: "current-ts-chebyshev-material-preference-in-two-dimensions",
			fixture: material,
			operations: [
				startFn("owner", "pick"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.deepEqual(
					state.items.map((item) => item.id),
					[
						"owner",
						"b",
					],
				);
				assert.equal(state.spaceUidByInstance['["inventory","a","room"]'], undefined);
				assert.equal(state.jobs.length, 0);
			},
		},
		{
			name: "wasm32-large-material-request-is-an-ordinary-atomic-refusal",
			fixture: largeMaterial,
			operations: [
				startFn("owner", "pick"),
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
				assert.deepEqual(state.items, largeMaterial.state.items);
				assert.deepEqual(state.spaceUidByInstance, largeMaterial.state.spaceUidByInstance);
				assert.equal(state.jobs.length, 0);
				assert.equal(state.cheats.everEnabled, true);
			},
		},
	] satisfies readonly OutcomeTrace[];
	return yield* runOutcomeTracesFx(traces);
});
