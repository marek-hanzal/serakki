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

export const runMovementShadowFx = Effect.fn("runMovementShadowFx")(function* (input: unknown) {
	const traces: OutcomeTrace[] = [];
	const add = (name: string, outcomes: OutcomeSchema.Type[], steps = 4) => {
		const fixture = OutcomeFixtureSchema.parse(input);
		addOutcomeLineFn(fixture, 14, 1000, outcomes);
		traces.push({
			name,
			fixture,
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
	add("move-live-selector-route-and-contact", [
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
	]);
	add("move-empty-target-keeps-paid-ready-work", [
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
	]);
	add("move-wander-global-stream", [
		{
			type: "move",
		},
		{
			type: "move",
		},
	]);
	add("retired-exact-self-does-not-rebind-move", [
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
	]);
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
	add("positioned-spawn-admits-global-board-without-contact", [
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
	]);
	add("positioned-spawn-capacity-block-rolls-back-earlier-counter", [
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
	]);
	return yield* runOutcomeTracesFx(traces);
});
