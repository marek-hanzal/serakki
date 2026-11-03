import { z } from "zod";

export const SpaceSimulationCursorIssueSchema = z
	.object({
		type: z.literal("space:simulation-cursor"),
	})
	.strict();
export type SpaceSimulationCursorIssueSchema = typeof SpaceSimulationCursorIssueSchema;
export namespace SpaceSimulationCursorIssueSchema {
	export type Type = z.infer<SpaceSimulationCursorIssueSchema>;
}
