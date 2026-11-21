import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const BranchOrderUids = {
	counter: 701,
	untouched: 702,
	receive: 703,
	apply: 704,
	stock: 705,
} as const;
const L = BranchOrderUids;
const counters = [
	{
		uid: L.counter,
		initial: 0,
		min: 0,
		max: 10,
	},
];
const increment = {
	type: "counter",
	counterUid: L.counter,
	delta: 1,
} as const;
const base = createInteractionTestConfig({
	board: {
		width: 5,
		height: 5,
	},
	rule: {
		uid: L.apply,
		on: "apply",
		selector: {
			type: "item",
			itemUid: U.target,
		},
	},
});
/** Validated by the canonical schema; callers author only the two participant definitions. */
const configFn = (items: Readonly<Record<number, unknown>>) =>
	GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: L.counter,
				title: "Counter",
			},
		],
		items: {
			...base.items,
			...items,
		},
	});

// Each gate reads its own Self in the pinned pre-interaction World, never the other branch's write.
const once = {
	type: "sequence",
	available: L.untouched,
	outcome: [
		increment,
	],
} as const;
/** The Target definition owns a Receive rule for an incoming Source. */
export const receiveConfig = configFn({
	[U.source]: {
		...base.items[U.source],
		interactions: undefined,
		counters,
	},
	[U.target]: {
		...base.items[U.target],
		counters,
		conditions: [
			{
				uid: L.untouched,
				title: "Untouched",
				root: {
					type: "counter",
					counterUid: L.counter,
					max: 0,
				},
			},
		],
		interactions: [
			{
				uid: L.receive,
				on: "receive",
				selector: {
					type: "item",
					itemUid: U.source,
				},
				dragged: once,
				receiver: once,
			},
		],
	},
});
/** The Source stocks a Target in its own Inventory and applies to it by removing itself. */
export const subjectConfig = configFn({
	[U.source]: {
		...base.items[U.source],
		interactions: [
			{
				uid: L.apply,
				on: "apply",
				selector: {
					type: "item",
					itemUid: U.target,
				},
				// Removing the dragged owner destroys its Inventory, including the Target.
				dragged: {
					type: "roll",
					roll: [
						{
							chance: 0.5,
							outcome: [
								{
									type: "remove",
								},
							],
						},
					],
				},
				receiver: {
					type: "sequence",
					outcome: [
						increment,
					],
				},
			},
		],
		production: {
			lines: [
				{
					uid: L.stock,
					title: "Stock",
					runtimeMs: 0,
					input: [],
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "item",
								subject: "item",
								itemUid: U.target,
								quantity: {
									min: 1,
									max: 1,
								},
								destination: {
									type: "inventory",
									owner: "self",
									spaceUid: U.room9,
								},
							},
						],
					},
				},
			],
		},
	},
	[U.target]: {
		...base.items[U.target],
		counters,
	},
});
