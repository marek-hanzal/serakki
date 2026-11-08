import { z } from "zod";

/** Runtime admission verifies canonical time without rewriting the candidate. */
export const GameTimeIssueSchema = z
	.strictObject({
		type: z.literal("game:time"),
	})
	.meta({
		id: "GameTimeIssueSchema",
	});
export type GameTimeIssueSchema = typeof GameTimeIssueSchema;
export namespace GameTimeIssueSchema {
	export type Type = z.infer<GameTimeIssueSchema>;
}
