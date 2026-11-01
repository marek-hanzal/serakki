import { z } from "zod";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { QuerySchema } from "~/item-query/schema/QuerySchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Spawn targeting selects an existing Board identity, never a definition's initial cell. */
export const DropTargetSchema = z
	.discriminatedUnion("type", [
		z
			.object({
				type: z.literal("query"),
				query: QuerySchema,
			})
			.strict(),
		z
			.object({
				type: z.literal("space"),
				spaceUid: IdSchema,
				selector: SelectorSchema,
			})
			.strict(),
	])
	.meta({
		id: "DropTargetSchema",
		description:
			"Capture one real Board Item: nearest from the action origin with Query, or stable y/x/ID in an explicit global Space without distance. First use initializes a missing Space transactionally before selecting a real Item. Missing or changed targets block the owning attempt.",
	});
export type DropTargetSchema = typeof DropTargetSchema;
export namespace DropTargetSchema {
	export type Type = z.infer<DropTargetSchema>;
}
