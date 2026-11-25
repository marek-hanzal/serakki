import { z } from "zod";
import { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { TimerMsSchema } from "../../../../engine-run/src/timer/schema/TimerMsSchema";
import { LimitsSchema } from "../../../../engine-run/src/worker/schema/LimitsSchema";
import { WorldSchema } from "../../../../engine-run/src/world/schema/WorldSchema";

/** A fixed population that runs as fast as the native Session can sustain. */
export const ScenarioSchema = z
	.strictObject({
		world: WorldSchema,
		seed: GameRandomStateSchema,
		durationMs: z.int().positive(),
		warmupMs: z.int().nonnegative(),
		limits: LimitsSchema.omit({
			maxWallMs: true,
		}),
		reportEveryMs: TimerMsSchema,
		profile: z.boolean().default(false),
	})
	.refine(({ warmupMs, durationMs }) => warmupMs < durationMs, {
		path: [
			"warmupMs",
		],
		message: "Leave time to measure after warm-up.",
	});

export type ScenarioSchema = typeof ScenarioSchema;
export namespace ScenarioSchema {
	export type Type = z.infer<ScenarioSchema>;
}
