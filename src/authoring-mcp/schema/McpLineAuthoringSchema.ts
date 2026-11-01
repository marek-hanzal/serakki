import { z } from "zod";
import { LineAuthoringSchema } from "~/production-line/schema/LineAuthoringSchema";
import { McpInputSchema } from "~/authoring-mcp/schema/McpInputSchema";

/** MCP and Studio author the same material and Counter payment requirements. */
export const McpLineAuthoringSchema = LineAuthoringSchema.safeExtend({
	input: z.array(McpInputSchema).describe("Delivered material and Counter payment inputs."),
}).meta({
	...LineAuthoringSchema.meta(),
	id: "McpLineAuthoringSchema",
});

export type McpLineAuthoringSchema = typeof McpLineAuthoringSchema;
export namespace McpLineAuthoringSchema {
	export type Type = z.output<McpLineAuthoringSchema>;
}
