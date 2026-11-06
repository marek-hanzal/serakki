import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { RuleSchema } from "~/rule/schema/RuleSchema";

const GroupSchema = z
	.strictObject({
		type: z.literal("group"),
		uid: IdSchema.describe("Immutable group UID, unique across Conditions on its owner."),
		title: z.string().trim(),
		operator: z.enum([
			"and",
			"or",
		]),
		not: z.boolean().optional(),
		get children(): z.ZodArray<typeof NodeSchema> {
			return z.array(NodeSchema).min(1, "Add at least one child to this group.");
		},
	})
	.meta({
		id: "ConditionGroupSchema",
		description: "A nonempty ordered group of Rules and groups, with optional negation.",
	});

interface GroupInput extends Omit<ConditionSchema.Group, "children"> {
	children: NodeInput[];
}
type NodeInput = z.input<RuleSchema> | GroupInput;
const NodeSchema: z.ZodType<ConditionSchema.Node, NodeInput> = z.discriminatedUnion("type", [
	RuleSchema,
	GroupSchema,
]);

/** One owner-local boolean expression. Only groups carry local identities. */
export const ConditionSchema = z
	.object({
		uid: IdSchema.describe("Immutable Condition UID, unique within its owning Item or Space."),
		title: TitleSchema,
		root: NodeSchema,
	})
	.strict()
	.meta({
		id: "ConditionSchema",
		description: "An owner-local named Rule or nested boolean group.",
	});

export type ConditionSchema = typeof ConditionSchema;

export namespace ConditionSchema {
	export type Type = z.infer<ConditionSchema>;
	export type Group = {
		type: "group";
		uid: IdSchema.Type;
		title: string;
		operator: "and" | "or";
		not?: boolean;
		children: Node[];
	};
	export type Node = RuleSchema.Type | Group;
}
