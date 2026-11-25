import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { RollbackCargo } from "../../rollback/constant/RollbackCargo";
import { Uids } from "../constant/Uids";
import { holderIntervalMsFn } from "./holderIntervalMsFn";
import { itemFn } from "./itemFn";
import { lineFn } from "./lineFn";

/** The blocked Job replaces live Boards and retires its own Inventory before shipping to the full sink. */
export const createHolderFn = (inventoryDepth: number, rollbackBoards: number) => {
	const teardown = [
		...Array.from(
			{
				length: rollbackBoards,
			},
			(_, index) => ({
				type: "space-reset" as const,
				spaceUid: Uids.compactBoard,
				targetSpaceUid: Uids.firstGlobal + index,
			}),
		),
		{
			type: "space-reset",
			spaceUid: Uids.compactBoard,
			targetSpaceUid: Uids.reachBoard,
		},
		{
			type: "remove",
		},
	] satisfies z.input<typeof OutcomeSchema>[];
	const choiceFn = ({ itemUid, weight }: (typeof RollbackCargo)[number]) => ({
		type: "sequence" as const,
		weight,
		outcome: [
			{
				type: "playlist",
				playlistUid: Uids.shipmentPlaylist,
			},
			...teardown,
			{
				type: "item",
				subject: "item",
				itemUid,
				quantity: {
					min: 1,
					max: 1,
				},
				placement: "drop",
				destination: {
					type: "space",
					spaceUid: Uids.sink,
				},
			},
		] satisfies z.input<typeof OutcomeSchema>[],
	});
	return {
		...itemFn(Uids.holder, "Container"),
		ui: "production",
		counters: [
			{
				uid: Uids.holderCounter,
				initial: 0,
				min: 0,
			},
		],
		interval: [
			{
				uid: Uids.holderInterval,
				intervalMs: holderIntervalMsFn(inventoryDepth),
				type: "sequence",
				outcome: [
					{
						type: "counter",
						counterUid: Uids.holderCounter,
						delta: 1,
					},
				],
			},
		],
		production: {
			lines: [
				lineFn(
					Uids.open,
					"Open",
					[],
					[
						{
							type: "space",
							space: {
								type: "inventory",
								spaceUid: Uids.inventory,
							},
						},
					],
				),
				{
					uid: Uids.blocked,
					title: "Discard and ship",
					input: [],
					runtimeMs: SimulationStepMs,
					ui: "default",
					outcome: {
						type: "roll-set",
						sets: [
							choiceFn(RollbackCargo[0]),
							choiceFn(RollbackCargo[1]),
						],
					},
				},
			],
		},
	} satisfies z.input<ItemSchema>;
};
