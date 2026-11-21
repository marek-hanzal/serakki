import type { z } from "zod";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const IntervalPhaseUids = {
	owner: 1,
	peer: 2,
	newborn: 3,
	count: 10,
	ownerInterval: 30,
	peerInterval: 31,
	newbornInterval: 32,
	pay: 40,
	home: 100,
} as const;
const U = IntervalPhaseUids;

const counted = [
	{
		uid: U.count,
		initial: 0,
		min: 0,
		max: 1000,
	},
];

/** Three plain Items in one Board; each scenario authors only the Intervals it orders. */
export const createIntervalPhaseConfigFn = (
	board: GameConfigSchema.Type["spaces"][number]["board"],
	size: {
		readonly width: number;
		readonly height: number;
	},
) =>
	createTestConfigFn({
		counters: [
			{
				uid: U.count,
				title: "Count",
			},
		],
		spaces: [
			{
				uid: U.home,
				...size,
				board,
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: [
			{
				uid: U.owner,
				counters: counted,
			},
			{
				uid: U.peer,
			},
			{
				uid: U.newborn,
				counters: counted,
			},
		],
	});

export const intervalFn = (
	uid: number,
	intervalMs: number,
	outcome: z.infer<typeof OutcomeSchema>[] = [],
): ItemSchema.Type["interval"] => [
	{
		uid,
		intervalMs,
		type: "sequence" as const,
		outcome,
	},
];

export const payOrder: z.infer<typeof OutcomeSchema> = {
	type: "order",
	productionUid: U.pay,
	target: {
		type: "self",
	},
};

/** Owner's Interval orders its own zero-duration Line, which pays the Peer as material. */
export const createCaptureConfigFn = (ownerFirst: boolean) => {
	const config = createIntervalPhaseConfigFn(
		[
			{
				itemUid: ownerFirst ? U.owner : U.peer,
				x: 0,
				y: 0,
			},
			{
				itemUid: ownerFirst ? U.peer : U.owner,
				x: 1,
				y: 0,
			},
		],
		{
			width: 6,
			height: 6,
		},
	);
	config.items[U.owner]!.production = {
		lines: [
			{
				uid: U.pay,
				title: "Pay",
				ui: "default",
				runtimeMs: 0,
				input: [
					{
						type: "materials",
						quantity: 1,
						query: {
							distance: "any",
							selector: {
								type: "item",
								itemUid: U.peer,
							},
						},
					},
				],
				outcome: {
					type: "sequence",
					outcome: [],
				},
			},
		],
	};
	config.items[U.owner]!.interval = intervalFn(U.ownerInterval, 100, [
		payOrder,
	]);
	config.items[U.peer]!.interval = intervalFn(U.peerInterval, 1000);
	return config;
};
