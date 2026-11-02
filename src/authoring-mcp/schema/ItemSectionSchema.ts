import { z } from "zod";

/** Closed authored sections, never an arbitrary path into an Item. */
export const ItemSectionSchema = z
	.enum([
		"counters",
		"ruleSets",
		"conditions",
		"influences",
		"reactions",
		"moves",
		"production.lines",
		"interval.lines",
		"lifetime.lines",
		"production",
		"interval",
		"lifetime",
	])
	.meta({
		id: "urn:serakki:schema:mcp:item-section",
	});
export type ItemSectionSchema = typeof ItemSectionSchema;
export namespace ItemSectionSchema {
	export type Type = z.output<ItemSectionSchema>;
}
