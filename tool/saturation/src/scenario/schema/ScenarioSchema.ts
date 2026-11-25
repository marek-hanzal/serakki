import { z } from "zod";
import { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { TimerMsSchema } from "../../../../engine-run/src/timer/schema/TimerMsSchema";
import { LimitsSchema } from "../../../../engine-run/src/worker/schema/LimitsSchema";
import { WorldSchema } from "../../../../engine-run/src/world/schema/WorldSchema";

/** A seeded workload with a chain of Item-owned Inventories per global Board. */
export const ScenarioSchema = z
	.strictObject({
		world: WorldSchema,
		seed: GameRandomStateSchema,
		ramp: z.strictObject({
			ticksPerStage: z.int().positive(),
		}),
		limits: LimitsSchema,
		reportEveryMs: TimerMsSchema,
		profile: z
			.strictObject({
				spaces: z.int().positive(),
				ticks: z.int().positive(),
			})
			.optional(),
	})
	.superRefine(({ world, ramp, profile }, context) => {
		if (ramp.ticksPerStage < Math.ceil(world.intervalMs / SimulationStepMs))
			context.addIssue({
				code: "custom",
				path: [
					"ramp",
					"ticksPerStage",
				],
				message: "A stage must give each new Item enough Ticks to pulse.",
			});
		if (
			profile !== undefined &&
			(profile.spaces % world.globalSpaces !== 0 || profile.ticks > ramp.ticksPerStage)
		)
			context.addIssue({
				code: "custom",
				path: [
					"profile",
				],
				message: "Profile an actual Space count and a Tick window within that stage.",
			});
	});

export type ScenarioSchema = typeof ScenarioSchema;
export namespace ScenarioSchema {
	export type Type = z.infer<ScenarioSchema>;
}
