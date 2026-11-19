import type { z } from "zod";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";

// Form path inference stops at the recursive boundary. The editor writes the whole tree
// through its typed owner; admission still checks every key and descendant.
type DraftGroup = Omit<ConditionSchema.Group, "children"> & {
	[key: string]: unknown;
	children: DraftNode[];
};
type DraftNode = RuleSchema.Type | DraftGroup;

export type ConditionDraft = Omit<z.infer<typeof ConditionSchema>, "root"> & {
	root: DraftNode;
};
