import { z } from "zod";

export const InventorySpaceMin = 20_000;
export const InventorySpaceMax = 29_999;

/** Allocated addresses belong exclusively to live item-owned rooms. */
export const InventorySpaceSchema = z
	.number()
	.int()
	.min(InventorySpaceMin)
	.max(InventorySpaceMax)
	.meta({
		id: "InventorySpaceSchema",
		description: "An item-owned Inventory address from 20000 through 29999.",
	});
export type InventorySpaceSchema = typeof InventorySpaceSchema;
export namespace InventorySpaceSchema {
	export type Type = z.infer<InventorySpaceSchema>;
}
