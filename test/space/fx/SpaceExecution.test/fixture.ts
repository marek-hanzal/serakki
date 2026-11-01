import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { inventoryTestConfigFn } from "~test/space/support/inventoryTestConfig";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
	constantProductionConditions,
} from "~test/condition/support/constantConditions";

export const logic = {
	ruleSets: constantConditions.ruleSets,
	conditions: constantConditions.conditions,
};
export const tableFn = (
	outcome: [
		OutcomeSchema.Type,
		...OutcomeSchema.Type[],
	],
): OutcomeTableSchema.Type => [
	{
		...constantOutcomeConditions,
		weight: 1,
		roll: [
			{
				type: "guaranteed" as const,
				outcome,
			},
		],
	},
];
export const spawnFn = (itemUid: string): OutcomeSchema.Type => ({
	type: "item",
	subject: "item",
	itemUid,
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "drop",
	...constantOutcomeConditions,
});
export const costs: InputSchema.Type[] = [
	{
		type: "materials",
		mode: "consume",
		query: {
			selector: {
				type: "item",
				itemUid: "ore",
			},
			distance: "any",
		},
		quantity: {
			min: 1,
			max: 1,
		},
	},
	{
		type: "counter",
		target: {
			type: "query",
			query: {
				selector: {
					type: "item",
					itemUid: "bank",
				},
				distance: "any",
			},
		},
		counterUid: "fuel",
		cost: 1,
	},
];
export const configFn = (room: Partial<SpaceSchema.Type> = {}, bankInitial = 2) => {
	const base = inventoryTestConfigFn();
	const itemFn = (uid: string) => ({
		...base.items.token,
		uid,
		title: uid,
		lines: [],
	});
	const transform = {
		uid: "space:transform",
		title: "Transform",
		...constantLineConditions,
		input: costs,
		outcome: tableFn([
			spawnFn("bar"),
		]),
	};
	return GameConfigSchema.parse({
		...base,
		items: {
			ore: itemFn("ore"),
			bar: itemFn("bar"),
			fog: itemFn("fog"),
			spark: itemFn("spark"),
			owner: itemFn("owner"),
			bank: {
				...itemFn("bank"),
				counters: [
					{
						uid: "fuel",
						name: "fuel",
						title: "Fuel",
						initial: bankInitial,
						min: 0,
						max: 2,
					},
				],
			},
			producer: {
				...itemFn("producer"),
				lines: [
					{
						...transform,
						uid: "item:transform",
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "item:work",
							lineUid: "item:transform",
							runtimeMs: 100,
							default: true,
							ui: "default",
							...constantProductionConditions,
						},
					],
				},
			},
		},
		start: {
			time: 720,
			currentSpaceUid: "home",
			initialSpaceUids: [
				"home",
			],
		},
		spaces: [
			{
				uid: "home",
				title: "Home",
				width: 8,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room",
				title: "Room",
				width: 8,
				height: 1,
				atmosphereUid: "atmosphere:default",
				...logic,
				board: [
					{
						x: 0,
						y: 0,
						itemUid: "ore",
					},
					{
						x: 1,
						y: 0,
						itemUid: "bank",
					},
				],
				lines: [
					transform,
					{
						uid: "space:fog",
						title: "Fog",
						...constantLineConditions,
						input: [],
						outcome: tableFn([
							spawnFn("fog"),
						]),
					},
					{
						uid: "space:spark",
						title: "Spark",
						...constantLineConditions,
						input: [],
						outcome: tableFn([
							spawnFn("spark"),
						]),
					},
				],
				interval: {
					intervalMs: 200,
					lines: [
						{
							lineUid: transform.uid,
							weight: 1,
						},
					],
				},
				lifetime: {
					durationMs: 300,
					lines: [
						{
							lineUid: "space:spark",
							weight: 1,
						},
					],
				},
				reactions: [
					{
						uid: "weather",
						title: "Weather",
						conditionUid: "condition:always",
						lines: [
							{
								lineUid: "space:fog",
								weight: 1,
							},
						],
					},
				],
				...room,
			},
			{
				uid: "alternate",
				title: "Alternate",
				width: 3,
				height: 1,
				origin: {
					x: 2,
					y: 0,
				},
				mask: [
					{
						x: 1,
						y: 0,
					},
				],
				atmosphereUid: "atmosphere:default",
				...logic,
				board: [],
				lines: [
					{
						uid: "alternate:spawn",
						title: "Spawn",
						...constantLineConditions,
						input: [],
						outcome: tableFn([
							spawnFn("spark"),
						]),
					},
				],
				interval: {
					intervalMs: 100,
					lines: [
						{
							lineUid: "alternate:spawn",
							weight: 1,
						},
					],
				},
			},
		],
	});
};
export const home = readSpaceInstanceIdFn({
	spaceUid: "home",
});
export const globalRoom = readSpaceInstanceIdFn({
	spaceUid: "room",
});
export const ownedRoomFn = (ownerItemId: string) =>
	readSpaceInstanceIdFn({
		spaceUid: "room",
		ownerItemId,
	});

export const initializeFx = (owned = true, producer = false) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const initialized = yield* resolveSpaceInstanceFx({
				runtime,
				spaceUid: "home",
			});
			if (initialized === undefined) throw new Error("Missing home");
			let draft = initialized.runtime;
			if (owned)
				for (const [index, id] of [
					"first",
					"second",
				].entries()) {
					const item = yield* createRuntimeItemFx({
						id,
						item: yield* resolveItemFx({
							itemUid: "owner",
						}),
						location: {
							scope: "board",
							space: home,
							position: {
								x: index,
								y: 0,
							},
						},
					});
					draft = {
						...draft,
						items: [
							...draft.items,
							item,
						],
					};
				}
			for (const ownerItemId of [
				undefined,
				...(owned
					? [
							"first",
							"second",
						]
					: []),
			]) {
				const resolved = yield* resolveSpaceInstanceFx({
					runtime: draft,
					spaceUid: "room",
					ownerItemId,
				});
				if (resolved === undefined) throw new Error("Missing room");
				draft = resolved.runtime;
			}
			if (producer)
				draft = {
					...draft,
					items: [
						...draft.items,
						yield* createRuntimeItemFx({
							id: "producer",
							item: yield* resolveItemFx({
								itemUid: "producer",
							}),
							location: {
								scope: "board",
								space: globalRoom,
								position: {
									x: 2,
									y: 0,
								},
							},
						}),
					],
				};
			return [
				draft,
				draft,
			] as const;
		}),
	);
