import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RustAppliedSchema } from "~/game-worker-shadow/schema/RustAppliedSchema";
import { RustMutationResultSchema } from "~/game-worker-shadow/schema/RustMutationResultSchema";
import { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";

/** Runtime-only identity metadata is checked in addition to portable State. */
export const RustRecordedAppliedSchema = RustAppliedSchema.extend({
	outcome: z.discriminatedUnion("kind", [
		z.strictObject({
			kind: z.literal("ok"),
			result: RustMutationResultSchema,
		}),
		z.strictObject({
			kind: z.literal("error"),
			error: GameWorkerErrorSchema,
		}),
	]),
	identityReplay: z.strictObject({
		status: z.enum([
			"matched",
			"exhausted",
			"unused",
		]),
		consumed: z.number().int().nonnegative(),
		provided: z.number().int().nonnegative(),
	}),
	runtimeIdentity: z.strictObject({
		revisions: z.record(IdSchema, IdSchema),
		movementHolds: z.record(IdSchema, IdSchema),
	}),
});
export type RustRecordedAppliedSchema = typeof RustRecordedAppliedSchema;
export namespace RustRecordedAppliedSchema {
	export type Type = z.infer<RustRecordedAppliedSchema>;
}
