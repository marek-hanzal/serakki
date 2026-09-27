import { z } from "zod";
import { LineAuthoringSchema, LineSchema } from "~/production-line/schema/LineSchema";
import { McpInputSchema } from "./McpInputSchema";

/** New Lines use the Editor's separate material delivery and Unit payment inputs. */
export const McpLineAuthoringSchema = LineAuthoringSchema.safeExtend({
	input: z.array(McpInputSchema).describe("Material delivery and separate unit payment inputs."),
}).meta({
	...LineAuthoringSchema.meta(),
	id: "McpLineAuthoringSchema",
});

export type McpLineAuthoringSchema = typeof McpLineAuthoringSchema;
export namespace McpLineAuthoringSchema {
	export type Type = z.output<McpLineAuthoringSchema>;
}

/** Focused create requires explicit presentation flags before assigning a Line UID. */
export const McpCompleteItemLineSchema = z
	.object(McpLineAuthoringSchema.shape)
	.extend({
		default: LineSchema.shape.default.removeDefault(),
		show: LineSchema.shape.show.removeDefault(),
		enable: LineSchema.shape.enable.removeDefault(),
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
