import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { BoardCommandStepSchema } from "~/editor-board/schema/BoardCommandStepSchema";
export const BoardCommandBatchResultSchema = z
	.object({
		status: z.enum([
			"success",
			"failed",
		]),
		steps: z.array(BoardCommandStepSchema).max(64),
		text: z.string(),
		screenshots: z
			.array(
				z
					.object({
						id: IdSchema,
						dataUrl: z.string().max(24 * 1024 * 1024),
					})
					.strict(),
			)
			.max(4),
	})
	.strict()
	.meta({
		id: "BoardCommandBatchResultSchema",
		description:
			"Ordered typed Board results plus captured images; successful earlier effects remain committed after failure.",
	});
export type BoardCommandBatchResultSchema = typeof BoardCommandBatchResultSchema;
export namespace BoardCommandBatchResultSchema {
	export type Type = z.infer<BoardCommandBatchResultSchema>;
}
