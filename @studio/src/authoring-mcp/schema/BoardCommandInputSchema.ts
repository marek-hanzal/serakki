import { z } from "zod";
import { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";

/** MCP response presentation does not change the canonical command batch. */
export const BoardCommandInputSchema = BoardCommandSchema.safeExtend({
	response: z
		.enum([
			"full",
			"text",
		])
		.optional(),
	publishEvidence: z.boolean().optional(),
}).meta({
	$id: "urn:serakki:schema:mcp:board-command-input",
	title: "Studio Board command batch",
});
