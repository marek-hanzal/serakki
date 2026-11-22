import { z } from "zod";

/** The closed Item collections whose entries are addressed by stable UID, never by an arbitrary path or a shifting array index. */
export const ItemEntryCollectionSchema = z
	.enum([
		"counters",
		"conditions",
		"interactions",
		"interval",
		"production.lines",
	])
	.meta({
		id: "ItemEntryCollectionSchema",
		description:
			"One UID-addressed Item collection: initial Counters, Conditions, Interactions, Intervals or Production Lines.",
	});
export type ItemEntryCollectionSchema = typeof ItemEntryCollectionSchema;
export namespace ItemEntryCollectionSchema {
	export type Type = z.output<ItemEntryCollectionSchema>;
}
