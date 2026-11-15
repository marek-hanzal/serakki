import { z } from "zod";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

import { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";

/**
 * The single publication unit owned by the runtime store.
 *
 * `previousRuntime`, `runtime`, and `events` always belong to the same serialized
 * commit. Events are transient facts for that boundary, while `sequence` lets
 * subscribers preserve order even when multiple commands race to enter the store.
 */
export const CommittedTransitionSchema = z
	.object({
		sequence: z.number().int().nonnegative(),
		previousRuntime: RuntimeSchema.nullable(),
		runtime: RuntimeSchema,
		random: GameRandomStateSchema,
		events: z.array(GameEventSchema),
		simulationElapsedMs: z
			.number()
			.nonnegative()
			.multipleOf(SimulationStepMs)
			.optional()
			.describe(
				"Accepted fixed-step simulation budget of this exact publication. Omission means zero (initial snapshot or ordinary command). Transient; never saved as Runtime/State.",
			),
	})
	.strict()
	.meta({
		id: "CommittedTransitionSchema",
		description:
			"One sequenced atomically committed gameplay runtime snapshot with its bounded previous runtime and transient metadata describing that exact transition.",
	});

export type CommittedTransitionSchema = typeof CommittedTransitionSchema;

export namespace CommittedTransitionSchema {
	export type Type = z.infer<CommittedTransitionSchema>;
}
