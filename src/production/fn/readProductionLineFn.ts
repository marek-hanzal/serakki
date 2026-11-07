import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Production references use the authored recipe UID directly. */
export const readProductionLineFn = ({
	item,
	productionUid,
}: {
	readonly item: Pick<ItemSchema.Type, "production">;
	readonly productionUid: IdSchema.Type;
}) => item.production?.lines.find(({ uid }) => uid === productionUid);
