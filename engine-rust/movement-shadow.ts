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

const home = '["global","home"]';
const remote = '["global","remote"]';
const fresh = '["global","fresh"]';
const carrierRoom = '["inventory","carrier","room"]';
const nestedRoom = '["inventory","inner","room"]';

const moveFn = (itemUid: string): OutcomeSchema.Type => ({
	type: "move",
	target: {
		type: "item",
		itemUid,
	},
});

const positionedDrop: OutcomeSchema.Type = {
	type: "item",
	subject: "item",
	itemUid: "parcel",
	placement: "drop",
	quantity: {
		min: 2,
		max: 2,
	},
	target: {
		type: "position",
		spaceUid: "fresh",
		x: 1,
		y: 0,
	},
};

/** Deterministic routes retain exact identities, causal contacts and complete blocked candidates. */
export const runMovementShadowFx = Effect.fn("runMovementShadowFx")(function* (input: unknown) {
	const fixture = OutcomeFixtureSchema.parse(input);
	const movement = structuredClone(fixture);
	const movingOwner = movement.state.items.find((item) => item.id === "mover");
	assert.ok(movingOwner?.counters?.gate);
	movingOwner.counters.gate.value = 1;
	addOutcomeLineFn(movement, "mover", "walk-contact", [
		moveFn("contact"),
	]);
	addOutcomeLineFn(movement, "mover", "walk-carrier", [
		moveFn("carrier"),
	]);
	addOutcomeLineFn(movement, "mover", "walk-wander", [
		{
			type: "move",
		},
	]);
	const homeDefinition = movement.config.spaces.find((space) => space.uid === "home");
	assert.ok(homeDefinition);
	// The original nearest routes stay left of this corner. Wander has only the upward
	// free cell; the inert orthogonal occupant also prohibits its diagonal contact.
	homeDefinition.mask = [
		{
			x: 5,
			y: 0,
		},
	];
	movement.state.items.push(
		{
			...structuredClone(movingOwner),
			id: "wanderer",
			location: {
				space: home,
				position: {
					x: 5,
					y: 2,
				},
			},
		},
		{
			id: "wander-blocker",
			itemUid: "carrier",
			location: {
				space: home,
				position: {
					x: 4,
					y: 2,
				},
			},
		},
	);

	const late = structuredClone(fixture);
	late.state.jobs = [];
	addOutcomeLineFn(late, "mover", "late-placement", [
		moveFn("contact"),
		{
			type: "item",
			subject: "item",
			itemUid: "parcel",
			placement: "drop",
			quantity: {
				min: 15,
				max: 15,
			},
		},
	]);
	addOutcomeLineFn(late, "carrier", "leave-home", [
		{
			type: "item",
			subject: "self",
			placement: "drop",
			destination: {
				type: "space",
				spaceUid: "remote",
			},
		},
	]);

	const destinations = structuredClone(fixture);
	const source = destinations.config.items.mover;
	assert.ok(source?.interactions);
	source.interactions.push({
		uid: "transfer-to-carrier",
		on: "apply",
		selector: {
			type: "item",
			itemUid: "carrier",
		},
		dragged: {
			type: "sequence",
			outcome: [
				{
					type: "item",
					subject: "self",
					placement: "drop",
					destination: {
						type: "inventory",
						owner: "interaction-target",
						spaceUid: "room",
					},
				},
			],
		},
	});
	addOutcomeLineFn(destinations, "mover", "visit-carrier", [
		moveFn("carrier"),
	]);
	addOutcomeLineFn(destinations, "mover", "go-previous", [
		{
			type: "item",
			subject: "self",
			placement: "drop",
			destination: "previous",
		},
	]);
	addOutcomeLineFn(destinations, "mover", "go-global", [
		{
			type: "item",
			subject: "self",
			placement: "drop",
			destination: {
				type: "space",
				spaceUid: "remote",
			},
		},
	]);
	addOutcomeLineFn(destinations, "mover", "open-inventory", [
		{
			type: "item",
			subject: "item",
			itemUid: "parcel",
			placement: "drop",
			quantity: {
				min: 1,
				max: 1,
			},
			destination: {
				type: "inventory",
				owner: "self",
				spaceUid: "room",
			},
		},
	]);
	addOutcomeLineFn(destinations, "mover", "positioned-drop", [
		positionedDrop,
	]);

	const contactRetry = structuredClone(fixture);
	const parcel = contactRetry.config.items.parcel;
	assert.ok(parcel?.interactions?.[0]?.dragged);
	parcel.conditions.push({
		uid: "open-time",
		title: "Open time",
		root: {
			type: "time",
			min: 900,
			max: 1000,
			not: false,
		},
	});
	parcel.interactions[0].dragged.available = "open-time";
	addOutcomeLineFn(contactRetry, "mover", "retry-positioned", [
		positionedDrop,
	]);

	const retired = structuredClone(fixture);
	addOutcomeLineFn(retired, "mover", "replace-then-move", [
		{
			type: "replace",
			itemUid: "parcel",
		},
		moveFn("contact"),
	]);

	const traces: OutcomeTrace[] = [
		{
			name: "move-live-targets-and-contact",
			fixture: movement,
			operations: [
				startFn("mover", "walk-contact"),
				advanceFn(1),
				startFn("mover", "walk-carrier"),
				advanceFn(1),
				startFn("mover", "walk-contact"),
				advanceFn(1),
				startFn("mover", "walk-contact"),
				advanceFn(1),
				startFn("wanderer", "walk-wander"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				const mover = state.items.find((item) => item.id === "mover");
				assert.ok(mover);
				assert.deepEqual(mover.location, {
					space: home,
					position: {
						x: 3,
						y: 0,
					},
				});
				assert.equal(mover.counters?.hits?.value, 2);
				assert.equal(mover.interactionSequence, 1);
				assert.equal(
					state.items.find((item) => item.id === "goal")?.counters?.touches?.value,
					0,
				);
				assert.equal(
					state.items.find((item) => item.id === "remote-goal")?.location.space,
					remote,
				);
				const wanderer = state.items.find((item) => item.id === "wanderer");
				assert.ok(wanderer);
				assert.deepEqual(wanderer.location, {
					space: home,
					position: {
						x: 5,
						y: 1,
					},
				});
				assert.equal(wanderer.interactionSequence, undefined);
				assert.equal(wanderer.counters?.hits?.value, 0);
				assert.deepEqual(
					state.items.find((item) => item.id === "wander-blocker")?.location.position,
					{
						x: 4,
						y: 2,
					},
				);
				assert.deepEqual(state.jobs, []);
			},
		},
		{
			name: "move-late-block-paid-retry",
			fixture: late,
			operations: [
				startFn("mover", "late-placement"),
				advanceFn(1),
				startFn("mover", "late-placement"),
				advanceFn(1),
				startFn("carrier", "leave-home"),
				advanceFn(2),
			],
			assertFinal: (state) => {
				assert.equal(state.jobs.length, 0);
				assert.equal(state.time, 720.15);
				assert.deepEqual(state.items.find((item) => item.id === "mover")?.location, {
					space: home,
					position: {
						x: 1,
						y: 0,
					},
				});
				assert.equal(
					state.items.find((item) => item.id === "carrier")?.location.space,
					remote,
				);
				assert.equal(
					state.items.filter(
						(item) => item.itemUid === "parcel" && item.location.space === home,
					).length,
					15,
				);
				assert.equal(
					state.items.find((item) => item.id === "mover")?.counters?.hits?.value,
					0,
				);
			},
		},
		{
			name: "self-drop-destinations-and-positioned-placement",
			fixture: destinations,
			operations: [
				startFn("mover", "visit-carrier"),
				advanceFn(50),
				startFn("mover", "visit-carrier"),
				advanceFn(50),
				startFn("mover", "visit-carrier"),
				advanceFn(50),
				startFn("mover", "go-previous"),
				advanceFn(50),
				startFn("mover", "go-global"),
				advanceFn(50),
				startFn("mover", "open-inventory"),
				advanceFn(50),
				startFn("mover", "positioned-drop"),
				advanceFn(50),
			],
			assertFinal: (state) => {
				const mover = state.items.find((item) => item.id === "mover");
				assert.ok(mover?.inventories?.room);
				assert.deepEqual(mover.location, {
					space: remote,
					position: {
						x: 2,
						y: 0,
					},
				});
				assert.equal(mover.interactionSequence, 1);
				assert.equal(state.spaceUidByInstance[carrierRoom], "wide");
				assert.equal(state.spaceUidByInstance[mover.inventories.room], "room");
				assert.ok(
					state.items.some(
						(item) =>
							item.itemUid === "parcel" &&
							item.location.space === mover.inventories?.room &&
							item.location.position.x === 1 &&
							item.location.position.y === 1,
					),
				);
				const placed = state.items.filter(
					(item) => item.itemUid === "parcel" && item.location.space === fresh,
				);
				assert.deepEqual(
					placed.map((item) => item.counters?.uses?.value),
					[
						0,
						0,
					],
				);
				assert.deepEqual(
					placed.map((item) => item.interactionSequence),
					[
						undefined,
						undefined,
					],
				);
				assert.deepEqual(state.jobs, []);
				assert.equal(state.currentSpace, home);
				assert.equal(state.previousSpace, nestedRoom);
			},
		},
		{
			name: "positioned-placement-ignores-contact-gate-and-retries-capacity",
			fixture: contactRetry,
			operations: [
				startFn("mover", "retry-positioned"),
				advanceFn(1),
				startFn("mover", "retry-positioned"),
				advanceFn(1),
				{
					op: "session.preferences",
					payload: {
						simpleMode: false,
						cheats: true,
					},
				},
				{
					op: "cheat.setWorldTime",
					payload: {
						time: 900,
					},
				},
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.equal(state.time, 900.0375);
				assert.equal(state.jobs.length, 2);
				assert.equal(state.jobs[0]?.id, "carrier-job");
				assert.equal(state.jobs[0]?.remainingMs, 100);
				assert.equal(state.jobs[1]?.ownerItemId, "mover");
				assert.equal(state.jobs[1]?.remainingMs, 0);
				assert.equal(state.items.filter((item) => item.location.space === fresh).length, 3);
				const placed = state.items.filter(
					(item) => item.itemUid === "parcel" && item.location.space === fresh,
				);
				assert.deepEqual(
					placed.map((item) => item.counters?.uses?.value),
					[
						0,
						0,
					],
				);
				assert.equal(state.items.find((item) => item.id === "mover")?.location.space, home);
			},
		},
		{
			name: "move-keeps-retired-exact-self",
			fixture: retired,
			operations: [
				startFn("mover", "replace-then-move"),
				advanceFn(1),
			],
			assertFinal: (state) => {
				assert.ok(!state.items.some((item) => item.id === "mover"));
				const successor = state.items.find((item) => item.itemUid === "parcel");
				assert.ok(successor);
				assert.deepEqual(successor.location, {
					space: home,
					position: {
						x: 0,
						y: 1,
					},
				});
				assert.equal(successor.counters?.uses?.value, 0);
				assert.equal(successor.interactionSequence, undefined);
			},
		},
	];
	return yield* runOutcomeTracesFx(traces);
});
