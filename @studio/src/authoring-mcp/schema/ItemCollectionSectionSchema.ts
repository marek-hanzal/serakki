import { ItemSectionSchema } from "./ItemSectionSchema";

export const ItemCollectionSectionSchema = ItemSectionSchema.exclude([
	"production",
]);
