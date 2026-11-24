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
						dataUrl: z
							.string()
							.max(24 * 1024 * 1024)
							.regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/u),
					})
					.strict(),
			)
			.max(4),
	})
	.strict();
/** Ordered typed Board results plus captured images; successful earlier effects remain committed after failure. */
export const BoardCommandBatchResultSchema = z.union([
	SettledBatchSchema,
	z
		.object({
			status: z.literal("failed"),
			steps: z.tuple([]),
			text: z.string(),
			screenshots: z.tuple([]),
			failure: BoardCommandRequestFailureSchema,
		})
		.strict(),
]);

export type BoardCommandBatchResultSchema = typeof BoardCommandBatchResultSchema;
export namespace BoardCommandBatchResultSchema {
	export type Type = z.infer<BoardCommandBatchResultSchema>;
}
