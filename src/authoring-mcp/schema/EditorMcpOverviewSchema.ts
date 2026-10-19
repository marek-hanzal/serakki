import { z } from "zod";

import { EditorMcpPortSchema } from "./EditorMcpPortSchema";
import { EditorMcpStatusSchema } from "./EditorMcpStatusSchema";

export const EditorMcpOverviewSchema = z
	.object({
		port: EditorMcpPortSchema,
		local: EditorMcpStatusSchema,
	})
	.strict();

export type EditorMcpOverviewSchema = typeof EditorMcpOverviewSchema;

export namespace EditorMcpOverviewSchema {
	export type Type = z.infer<EditorMcpOverviewSchema>;
}
