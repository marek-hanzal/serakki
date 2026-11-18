import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Native launch framing is ephemeral; it never changes Project Start. */
export const StudioBoardLaunchSearchSchema = z.object({
	space: IdSchema.optional(),
	paused: z.boolean().optional(),
	launch: OpaqueIdSchema.optional(),
});
export type StudioBoardLaunchSearchSchema = typeof StudioBoardLaunchSearchSchema;
export namespace StudioBoardLaunchSearchSchema {
	export type Type = z.infer<StudioBoardLaunchSearchSchema>;
}
