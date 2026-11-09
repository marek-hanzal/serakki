import type { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** An Inventory definition UID also becomes a key in the owner's saved bindings. */
export const InventorySpaceUidSchema = IdSchema.refine((uid) => uid !== "__proto__", {
	message: "Inventory Space UID must survive JSON record parsing.",
});

export type InventorySpaceUidSchema = typeof InventorySpaceUidSchema;
export namespace InventorySpaceUidSchema {
	export type Type = z.infer<InventorySpaceUidSchema>;
}
