import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { BoardCommandStepSchema } from "~studio/studio-command/schema/BoardCommandStepSchema";
import { BoardCommandRequestFailureSchema } from "~studio/studio-command/schema/BoardCommandRequestFailureSchema";
const SettledBatchSchema = z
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
						id: OpaqueIdSchema,
						dataUrl: z.string().max(24 * 1024 * 1024),
					})
					.strict(),
			)
			.max(4),
	})
	.strict();
export const BoardCommandBatchResultSchema = z
	.union([
		SettledBatchSchema,
		z
			.object({
				status: z.literal("failed"),
				steps: z.array(BoardCommandStepSchema).length(0),
				text: z.string(),
				screenshots: z
					.array(
						z
							.object({
								id: OpaqueIdSchema,
								dataUrl: z.string(),
							})
							.strict(),
					)
					.length(0),
				failure: BoardCommandRequestFailureSchema,
			})
			.strict(),
	])
	.meta({
		id: "BoardCommandBatchResultSchema",
		description:
			"Ordered typed Board results plus captured images; successful earlier effects remain committed after failure.",
	});
export type BoardCommandBatchResultSchema = typeof BoardCommandBatchResultSchema;
export namespace BoardCommandBatchResultSchema {
	export type Type = z.infer<BoardCommandBatchResultSchema>;
}
