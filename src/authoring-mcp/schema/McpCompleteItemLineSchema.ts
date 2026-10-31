import { z } from "zod";
import { McpLineAuthoringSchema } from "./McpLineAuthoringSchema";

/** Focused create requires explicit availability Conditions before assigning a Line UID. */
export const McpCompleteItemLineSchema = z
	.object(McpLineAuthoringSchema.shape)
	.strict()
	.meta({
		...McpLineAuthoringSchema.meta(),
		id: "McpCompleteItemLineSchema",
	});

export type McpCompleteItemLineSchema = typeof McpCompleteItemLineSchema;
export namespace McpCompleteItemLineSchema {
	export type Type = z.output<McpCompleteItemLineSchema>;
}
