import { IdSchema } from "~/game-value/schema/IdSchema";

/** An Inventory definition UID also becomes a key in the owner's saved bindings. */
export const InventorySpaceUidSchema = IdSchema.refine((uid) => uid !== "__proto__", {
	message: "Inventory Space UID must survive JSON record parsing.",
});
