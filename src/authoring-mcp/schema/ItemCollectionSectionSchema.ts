import type { z } from "zod";
import { ItemSectionSchema } from "./ItemSectionSchema";

export const ItemCollectionSectionSchema = ItemSectionSchema.exclude([
	"production",
	"interval",
	"lifetime",
]);
export type ItemCollectionSectionSchema = typeof ItemCollectionSectionSchema;
export namespace ItemCollectionSectionSchema {
	export type Type = z.output<ItemCollectionSectionSchema>;
}
