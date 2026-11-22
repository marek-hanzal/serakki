import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { ItemEntryCollectionSchema } from "./ItemEntryCollectionSchema";

const writeOperation = z
	.enum([
		"create",
		"replace",
	])
	.describe(
		"create appends a complete entry with an unused UID; replace swaps the whole entry with the same UID in place, so omitted optional fields clear.",
	);

const entryWrite = z.discriminatedUnion("at", [
	z.strictObject({
		operation: writeOperation,
		at: z.literal("counters"),
		value: InitialCounterSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		at: z.literal("conditions"),
		value: ConditionSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		at: z.literal("interactions"),
		value: InteractionSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		at: z.literal("interval"),
		value: IntervalSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		at: z.literal("production.lines"),
		value: ProductionLineSchema,
	}),
]);

/** One UID-addressed change to one entry or the order of one Item collection. */
export const ItemEditSchema = z
	.discriminatedUnion("operation", [
		entryWrite,
		z.strictObject({
			operation: z.literal("delete"),
			at: ItemEntryCollectionSchema,
			uid: IdSchema.describe("The existing entry to remove; nothing else cascades."),
		}),
		z.strictObject({
			operation: z.literal("order"),
			at: ItemEntryCollectionSchema,
			uids: z
				.array(IdSchema)
				.min(1)
				.describe(
					"Every current entry UID of this collection exactly once, in the new order.",
				),
		}),
	])
	.meta({
		id: "ItemEditSchema",
		description:
			"Edits run in order against the current Item; unaddressed entries and fields stay. Deleting the last Interaction or Interval removes that field; Production must already exist to edit its Lines.",
	});
export type ItemEditSchema = typeof ItemEditSchema;
export namespace ItemEditSchema {
	export type Type = z.output<ItemEditSchema>;
}
