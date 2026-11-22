// long-file: 283 lines; one synthetic Inventory world owns its config and its exact restore checkpoint shape.
import type { z } from "zod";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const InventoryTestUids = {
	token: 11,
	warehouse: 12,
	upgrade: 13,
	home: 21,
	room: 22,
	room7: 23,
	initial: 24,
	uninitialized: 25,
	empty: 26,
	room9: 27,
	atmosphere: 31,
	enter: 101,
	discard: 102,
	receive: 201,
	upgradeApply: 202,
} as const;
const U = InventoryTestUids;
/** A one-set roll-set that always draws its outcomes; `T` stays narrow for Interaction branches. */
const certainFn = <const T>(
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

/**
 * A Warehouse whose Enter Line opens its own Room Inventory, whose Discard Line removes it from any
 * Space and whose Receive stores the dragged Item there; an Upgrade applied to a Warehouse replaces
 * it. The Room template holds one Token.
 */
export const inventoryTestConfigFn = () =>
	createTestConfigFn({
		atmospheres: [
			{
				uid: U.atmosphere,
				title: "Default",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		spaces: [
			{
				uid: U.room,
				width: 2,
				height: 1,
				board: [
					{
						itemUid: U.token,
						x: 0,
						y: 0,
					},
				],
			},
			...[
				U.home,
				U.room7,
				U.initial,
				U.uninitialized,
				U.empty,
				U.room9,
			].map((uid) => ({
				uid,
				width: 6,
				height: 1,
			})),
		],
		items: [
			{
				uid: U.token,
			},
			{
				uid: U.warehouse,
				interactions: [
					{
						uid: U.receive,
						on: "receive",
						selector: {
							type: "any",
						},
						dragged: certainFn([
							{
								type: "item",
								subject: "self",
								placement: "drop",
								destination: {
									type: "inventory",
									spaceUid: U.room,
									owner: "interaction-target",
								},
							},
						]),
					},
				],
				production: {
					lines: [
						{
							uid: U.enter,
							title: "Enter",
							input: [],
							outcome: certainFn([
								{
									type: "space",
									space: {
										type: "inventory",
										spaceUid: U.room,
									},
								},
							]),
							runtimeMs: 0,
							ui: "default",
						},
						{
							uid: U.discard,
							title: "Discard",
							input: [],
							outcome: certainFn([
								{
									type: "remove",
								},
							]),
							runtimeMs: 0,
							ui: "default",
						},
					],
				},
			},
			{
				uid: U.upgrade,
				interactions: [
					{
						uid: U.upgradeApply,
						on: "apply",
						selector: {
							type: "item",
							itemUid: U.warehouse,
						},
						dragged: certainFn([
							{
								type: "remove",
							},
						]),
						receiver: certainFn([
							{
								type: "replace",
								itemUid: U.warehouse,
							},
						]),
					},
				],
			},
		],
	});

/** The Warehouse Enter Line's single certain roll set, returned for tests that reshape it in place. */
export const readEnterRollSetFn = (config: ReturnType<typeof inventoryTestConfigFn>) => {
	const plan = config.items[U.warehouse]!.production!.lines[0]!.outcome;
	const set = plan?.type === "roll-set" ? plan.sets[0] : undefined;
	if (set?.type !== "roll") throw new Error("Missing the certain Enter roll.");
	return set;
};

export const inventoryStateFn = (
	items: readonly {
		id: number;
		revision: number;
		itemUid: number;
		x: number;
	}[] = [
		{
			id: 2,
			revision: 3,
			itemUid: U.warehouse,
			x: 0,
		},
		{
			id: 4,
			revision: 5,
			itemUid: U.warehouse,
			x: 1,
		},
		{
			id: 6,
			revision: 7,
			itemUid: U.token,
			x: 2,
		},
	],
) =>
	StateSchema.parse({
		timeOfDayMs: 43_200_000,
		currentSpace: 1,
		spaces: [
			{
				id: 1,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
		],
		items: items.map(({ id, revision, itemUid, x }) => ({
			id,
			revision,
			itemUid,
			location: {
				space: 1,
				position: {
					x,
					y: 0,
				},
			},
		})),
		jobs: [],
	});

/** Only initial synthetic restore receipts; real continuation captures the complete C++ checkpoint. */
export const inventoryCheckpointFn = (state: z.infer<typeof StateSchema> = inventoryStateFn()) =>
	CheckpointSchema.parse({
		sequence: 0,
		identityCursor: Math.max(
			0,
			...state.spaces.map(({ id }) => id),
			...state.items.flatMap(({ id, revision, itemHoldId }) => [
				id,
				revision,
				itemHoldId ?? 0,
			]),
			...state.jobs.map(({ id }) => id),
		),
		random: [
			1,
			2,
			3,
			4,
		],
		state,
	});
