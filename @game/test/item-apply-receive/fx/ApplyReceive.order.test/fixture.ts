import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	sequenceFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import type { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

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
/** Validated by the canonical schema; callers author only the two participant definitions. */
const configFn = (items: createTestConfigFn.Item[]) =>
	createInteractionTestConfig({
		board: {
			width: 5,
			height: 5,
		},
		counters: [
			{
				uid: L.counter,
				title: "Counter",
			},
		],
		items,
	});

// Each gate reads its own Self in the pinned pre-interaction World, never the other branch's write.
const once = {
	...sequenceFn(increment),
	available: L.untouched,
};
/** The Target definition owns a Receive rule for an incoming Source. */
export const receiveConfig = configFn([
	{
		uid: U.source,
		counters,
	},
	{
		uid: U.target,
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
]);
/* A contact on Source orders whichever receiver actually meets it. */
export const selfOrderConfig = configFn([
	{
		uid: U.source,
		interactions: [
			{
				uid: L.apply,
				on: "apply",
				selector: {
					type: "any",
				},
				receiver: sequenceFn({
					type: "order",
					target: {
						type: "self",
					},
					productionUid: L.stock,
				}),
			},
		],
	},
	{
		uid: U.target,
		production: {
			lines: [
				{
					uid: L.stock,
					title: "Stock",
					runtimeMs: 500,
					input: [],
					outcome: {
						type: "sequence",
						outcome: [],
					},
				},
			],
		},
	},
]);
