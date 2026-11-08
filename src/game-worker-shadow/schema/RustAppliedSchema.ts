import { z } from "zod";
import { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";

/** Finite core reply; Worker admission and the public command result remain TS-owned. */
export const RustAppliedSchema = z.strictObject({
	sequence: z.number().int().nonnegative(),
	state: StateSchema,
	events: z.array(GameEventSchema),
	outcome: z.discriminatedUnion("kind", [
		z.strictObject({
			kind: z.literal("ok"),
			result: z.unknown(),
		}),
		z.strictObject({
			kind: z.literal("error"),
			error: GameWorkerErrorSchema,
		}),
	]),
});
export type RustAppliedSchema = typeof RustAppliedSchema;
export namespace RustAppliedSchema {
	export type Type = z.infer<RustAppliedSchema>;
}
