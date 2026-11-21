import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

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
	atmosphere: 200,
	material: 300,
	artwork: 301,
} as const;
const U = IntervalPhaseUids;

const itemFn = (uid: number, title: string, counted: boolean): ItemSchema.Type => ({
	uid,
	title,
	ui: "detail",
	trigger: "open",
	conditions: [],
	artwork: {
		scale: 1,
		materialUid: U.material,
	},
	counters: counted
		? [
				{
					uid: U.count,
					initial: 0,
					min: 0,
					max: 1000,
				},
			]
		: undefined,
});

/** Three plain Items in one Board; each scenario authors only the Intervals it orders. */
export const createIntervalPhaseConfigFn = (
	board: GameConfigSchema.Type["spaces"][number]["board"],
	size: {
		readonly width: number;
		readonly height: number;
	},
) =>
	GameConfigSchema.parse({
		meta: {
			id: "game:interval-phase",
			title: "Interval phase",
			defaultSpaceSize: size,
		},
		groups: [],
		counters: [
			{
				uid: U.count,
				title: "Count",
			},
		],
		cursors: {},
		resources: {
			hero: U.artwork,
		},
		materials: [
			createTestMaterial(U.material, U.artwork),
		],
		atmospheres: [
			{
				uid: U.atmosphere,
				title: "Day",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		spaces: [
			{
				uid: U.home,
				title: "Home",
				atmosphereUid: U.atmosphere,
				...size,
				board,
			},
		],
		start: {
			time: 720,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: {
			[U.owner]: itemFn(U.owner, "Owner", true),
			[U.peer]: itemFn(U.peer, "Peer", false),
			[U.newborn]: itemFn(U.newborn, "Newborn", true),
		},
	});

export const intervalFn = (
	uid: number,
	intervalMs: number,
	outcome: OutcomeSchema.Type[] = [],
): ItemSchema.Type["interval"] => [
	{
		uid,
		intervalMs,
		type: "sequence" as const,
		outcome,
	},
];

export const payOrder: OutcomeSchema.Type = {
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
