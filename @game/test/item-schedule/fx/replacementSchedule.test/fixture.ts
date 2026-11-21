import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const ReplacementTestUids = {
	mover: 11,
	old: 12,
	new: 13,
	initial: 21,
	room7: 22,
	move: 101,
	phase: 112,
	oldInterval: 211,
	oldPhase: 212,
	moverInterval: 311,
	moverPhase: 312,
	apply: 401,
	receive: 402,
	pulses: 501,
} as const;
const U = ReplacementTestUids;

/** A one-set roll-set that always draws its outcomes; `T` stays narrow for Interaction branches. */
export const certainFn = <const T>(
	outcome: [
		T,
		...T[],
	],
): {
	type: "roll-set";
	sets: [
		{
			type: "roll";
			weight: number;
			roll: [
				{
					chance: number;
					outcome: [
						T,
						...T[],
					];
				},
			];
		},
	];
} => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			weight: 1,
			roll: [
				{
					chance: 100,
					outcome,
				},
			],
		},
	],
});
export const removeOutcome = certainFn([
	{
		type: "remove",
	},
]);
export const pulseOutcome = {
	type: "sequence" as const,
	outcome: [
		{
			type: "counter" as const,
			counterUid: U.pulses,
			delta: 1,
		},
	],
};
const pulses = [
	{
		uid: U.pulses,
		min: 0,
		max: 100,
		initial: 0,
	},
];

/** Mover applies onto Old, which a Receive replaces with the Item carrying `timer`. */
export const createConfigFn = (
	timer: Pick<z.input<typeof ItemSchema>, "interval">,
	sameDefinition = false,
) => {
	const replacement = {
		uid: sameDefinition ? U.old : U.new,
		counters: pulses,
		...timer,
	};
	return createTestConfigFn({
		counters: [
			{
				uid: U.pulses,
				title: "Completed pulses",
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.initial,
			initialSpaceUids: [
				U.initial,
			],
		},
		items: [
			{
				uid: U.mover,
				counters: pulses,
				interactions: [
					{
						uid: U.apply,
						on: "apply",
						selector: {
							type: "item",
							itemUid: U.old,
						},
						dragged: removeOutcome,
						receiver: certainFn([
							{
								type: "replace",
								itemUid: replacement.uid,
							},
						]),
					},
				],
				production: {
					lines: [
						{
							uid: U.move,
							title: "Move",
							input: [],
							outcome: certainFn([
								{
									type: "move",
								},
							]),
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
			sameDefinition
				? replacement
				: {
						uid: U.old,
						interval: [
							U.oldInterval,
							U.oldPhase,
						].map((uid) => ({
							uid,
							intervalMs: 10000,
							type: "sequence" as const,
							outcome: [],
						})),
					},
			...(sameDefinition
				? []
				: [
						replacement,
					]),
		],
		spaces: [
			{
				uid: U.initial,
				width: 2,
				height: 1,
				board: [
					U.mover,
					U.old,
				].map((itemUid, x) => ({
					itemUid,
					x,
					y: 0,
				})),
			},
			{
				uid: U.room7,
				width: 2,
				height: 1,
			},
		],
	});
};
