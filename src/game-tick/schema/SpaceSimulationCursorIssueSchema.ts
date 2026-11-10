import { z } from "zod";

export const SpaceSimulationCursorIssueSchema = z
	.object({
		type: z.literal("space:simulation-cursor"),
	})
	.strict();
