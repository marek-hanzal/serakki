import { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";

/** The canonical command batch under its MCP catalog identity. */
export const BoardCommandInputSchema = BoardCommandSchema.meta({
	$id: "urn:serakki:schema:mcp:board-command-input",
	title: "Studio Board command batch",
});
