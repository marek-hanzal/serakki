import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { ItemSectionSchema } from "./ItemSectionSchema";
import { ItemCollectionSectionSchema } from "./ItemCollectionSectionSchema";

const capabilitySection = ItemSectionSchema.extract([
	"production",
	"interval",
]);
const writeOperation = z.enum([
	"create",
	"replace",
]);

const definitionWrite = z.discriminatedUnion("section", [
	z.strictObject({
		operation: writeOperation,
		section: z.literal("counters"),
		value: InitialCounterSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		section: z.literal("conditions"),
		value: ConditionSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		section: z.literal("production.lines"),
		value: ProductionLineSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		section: z.literal("interval"),
		value: IntervalSchema,
	}),
]);

const operation = z.discriminatedUnion("operation", [
	definitionWrite,
	z.strictObject({
		operation: z.literal("delete"),
		section: ItemCollectionSectionSchema,
		uid: IdSchema,
	}),
	z.strictObject({
		operation: z.literal("order"),
		section: ItemCollectionSectionSchema,
		uids: z.array(IdSchema),
	}),
	z.strictObject({
		operation: z.literal("clear"),
		section: capabilitySection,
	}),
]);

export const EditItemSectionsInputSchema = z
	.strictObject({
		itemUid: IdSchema.describe(
			"Exact owning Item; all definition UIDs resolve inside this scope.",
		),
		token: OpaqueIdSchema.describe(
			"The token from a current project read or successful authoring receipt.",
		),
		operations: z.array(operation).min(1).max(20),
		publishEvidence: z
			.boolean()
			.optional()
			.describe(
				"Capture the accepted before/after values of one replacement in production.lines.",
			),
	})
	.meta({
		id: "urn:serakki:schema:mcp:edit-item-sections-input",
		description:
			"One atomic Item-local batch. Create requires an explicit unused stable UID. Replace supplies a complete definition with its existing UID; omitted optional fields clear/default. Unaddressed peers and fields stay. Clear removes that capability and its bindings. Order requires every current identity exactly once. Intervals address their stable local UID; each replacement includes the complete action. Production Lines address the authored Line UID. Final canonical and reference admission runs before one guarded commit.",
	});
export type EditItemSectionsInputSchema = typeof EditItemSectionsInputSchema;
export namespace EditItemSectionsInputSchema {
	export type Type = z.output<EditItemSectionsInputSchema>;
	export type Operation = Type["operations"][number];
}
