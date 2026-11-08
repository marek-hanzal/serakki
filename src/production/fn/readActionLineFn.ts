import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

/** Action has one exact recipe; malformed or unfinished drafts never select a fallback. */
export const readActionLineFn = ({
	item,
}: {
	readonly item: Pick<ItemSchema.Type, "production">;
}): ProductionLineSchema.Type | undefined =>
	item.production?.lines.length === 1 ? item.production.lines[0] : undefined;
