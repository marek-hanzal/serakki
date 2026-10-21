import { z } from "zod";
import { LineAuthoringSchema } from "~/production-line/schema/LineAuthoringSchema";
import { McpInputSchema } from "~/authoring-mcp/schema/McpInputSchema";

/** New Lines use the Studio's separate material delivery and Unit payment inputs. */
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
