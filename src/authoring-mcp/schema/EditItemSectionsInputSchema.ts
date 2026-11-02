import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { CounterSchema } from "~/counter/schema/CounterSchema";
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { MoveSchema } from "~/item-move/schema/MoveSchema";
import { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import { ProductionSchema } from "~/production/schema/ProductionSchema";
import { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import { ItemSectionSchema } from "./ItemSectionSchema";

const collectionSection = ItemSectionSchema.exclude([
	"production",
	"interval",
	"lifetime",
]);
const capabilitySection = ItemSectionSchema.extract([
	"production",
	"interval",
	"lifetime",
]);
const writeOperation = z.enum([
	"create",
	"replace",
]);

const definitionWrite = z.discriminatedUnion("section", [
	z.strictObject({
		operation: writeOperation,
		section: z.literal("moves"),
		value: MoveSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		section: z.literal("counters"),
		value: CounterSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		section: z.literal("ruleSets"),
		value: RuleSetSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		section: z.literal("conditions"),
		value: ConditionSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		section: z.literal("influences"),
		value: InfluenceSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		section: z.literal("reactions"),
		value: ReactionSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		section: z.literal("production.lines"),
		value: ProductionSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		section: z.literal("interval.lines"),
		value: LineReferenceSchema,
	}),
	z.strictObject({
		operation: writeOperation,
		section: z.literal("lifetime.lines"),
		value: LineReferenceSchema,
	}),
]);

const configure = z.discriminatedUnion("section", [
	z.strictObject({
		operation: z.literal("configure"),
		section: z.literal("production"),
		maxQueueSize: ItemSchema.shape.production.unwrap().shape.maxQueueSize.removeDefault(),
	}),
	z.strictObject({
		operation: z.literal("configure"),
		section: z.literal("interval"),
		intervalMs: IntervalSchema.shape.intervalMs,
	}),
	z.strictObject({
		operation: z.literal("configure"),
		section: z.literal("lifetime"),
		durationMs: LifetimeSchema.shape.durationMs,
	}),
]);

const operation = z.discriminatedUnion("operation", [
	definitionWrite,
	z.strictObject({
		operation: z.literal("delete"),
		section: collectionSection,
		uid: IdSchema,
	}),
	z.strictObject({
		operation: z.literal("order"),
		section: collectionSection,
		uids: z.array(IdSchema),
	}),
	configure,
	z.strictObject({
		operation: z.literal("clear"),
		section: capabilitySection,
	}),
	z
		.strictObject({
			operation: z.literal("bind-line"),
			lineUid: IdSchema,
			enable: LineSchema.shape.enable.optional(),
			disable: LineSchema.shape.disable.optional(),
		})
		.refine((value) => value.enable !== undefined || value.disable !== undefined, {
			message: "Provide enable or disable; omitted bindings are preserved.",
		}),
]);

export const EditItemSectionsInputSchema = z
	.strictObject({
		itemUid: IdSchema.describe(
			"Exact owning Item; all definition UIDs resolve inside this scope.",
		),
		revision: NonNegativeIntegerSchema,
		operations: z.array(operation).min(1).max(20),
	})
	.meta({
		id: "urn:serakki:schema:mcp:edit-item-sections-input",
		description:
			"One atomic Item-local batch. Create requires an explicit unused stable UID. Replace supplies a complete definition with its existing UID; omitted optional fields clear/default. Unaddressed peers and fields stay. Configure changes only the named capability scalar, creating an empty capability when absent. Clear removes that capability and its bindings. Order requires every current identity exactly once. Timer reference identity is lineUid. Final canonical and reference admission runs before one guarded commit.",
	});
export type EditItemSectionsInputSchema = typeof EditItemSectionsInputSchema;
export namespace EditItemSectionsInputSchema {
	export type Type = z.output<EditItemSectionsInputSchema>;
	export type Operation = Type["operations"][number];
}
