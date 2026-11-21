import type { z } from "zod";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";

export const PositionedUids = {
	spawned: 11,
	target: 12,
	result: 13,
	output: 14,
	actor: 17,
	home: 101,
	remote: 105,
	line: 701,
	work: 702,
} as const;
const U = PositionedUids;

/** Spawns Items into the remote Board at (1,0); the spawned Item would Apply to the target. */
export const dropFn = (quantity = 1) =>
	({
		subject: "item" as const,
		type: "item",
		itemUid: U.spawned,
		quantity: {
			min: quantity,
			max: quantity,
		},
		placement: "drop",
		target: {
			type: "position",
			spaceUid: U.remote,
			x: 1,
			y: 0,
		},
	}) satisfies z.infer<typeof ItemOutcomeSchema>;
export const untargetedDropFn = (itemUid: number, spaceUid: number) =>
	({
		subject: "item" as const,
		type: "item",
		itemUid,
		quantity: {
			min: 1,
			max: 1,
		},
		placement: "drop",
		destination: {
			type: "space",
			spaceUid,
		},
	}) satisfies z.infer<typeof ItemOutcomeSchema>;

const applyToTarget = {
	uid: 501,
	on: "apply",
	selector: {
		type: "item",
		itemUid: U.target,
	},
	dragged: tableFn([
		{
			type: "remove",
		},
	]),
	receiver: tableFn([
		{
			type: "replace",
			itemUid: U.result,
		},
	]),
} satisfies InteractionSchema.Type;
const receiveAny = {
	...applyToTarget,
	uid: 502,
	on: "receive",
	selector: {
		type: "any",
	},
} satisfies InteractionSchema.Type;

/** The actor's zero-time Line emits `outcomes`; the remote Board is initialized only with a target. */
export const configFn = (outcomes: z.infer<typeof OutcomeSchema>[], remote: boolean) =>
	createTestConfigFn({
		items: [
			{
				uid: U.spawned,
				interactions: [
					applyToTarget,
				],
			},
			{
				uid: U.target,
				interactions: [
					receiveAny,
				],
				production: {
					lines: [
						{
							uid: U.work,
							title: "Work",
							runtimeMs: 1_000,
							input: [],
							outcome: tableFn([]),
						},
					],
				},
			},
			{
				uid: U.result,
			},
			{
				uid: U.output,
			},
			{
				uid: U.actor,
				production: {
					lines: [
						{
							uid: U.line,
							title: "Positioned output",
							runtimeMs: 0,
							input: [],
							outcome: tableFn(outcomes),
						},
					],
				},
			},
		],
		spaces: [
			U.home,
			U.remote,
		].map((uid) => ({
			uid,
			width: 4,
			height: 1,
		})),
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.home,
			initialSpaceUids: remote
				? [
						U.home,
						U.remote,
					]
				: [
						U.home,
					],
		},
	});
