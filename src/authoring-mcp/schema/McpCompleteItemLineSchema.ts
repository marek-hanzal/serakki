import { z } from "zod";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { McpLineAuthoringSchema } from "./McpLineAuthoringSchema";

/** Focused create requires explicit Conditions and Default before assigning a Line UID. */
export const McpCompleteItemLineSchema = z
	.object(McpLineAuthoringSchema.shape)
	.extend({
		default: LineSchema.shape.default.removeDefault(),
	})
	.strict()
	.meta({
		...McpLineAuthoringSchema.meta(),
		id: "McpCompleteItemLineSchema",
	});

export type McpCompleteItemLineSchema = typeof McpCompleteItemLineSchema;
export namespace McpCompleteItemLineSchema {
	export type Type = z.output<McpCompleteItemLineSchema>;
}
