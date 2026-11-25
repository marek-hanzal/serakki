import { z } from "zod";
import { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { TimerMsSchema } from "../../../../engine-run/src/timer/schema/TimerMsSchema";
import { LimitsSchema } from "../../../../engine-run/src/worker/schema/LimitsSchema";
import { Timing } from "../../world/constant/Timing";
import { Uids } from "../../world/constant/Uids";

/** One pair of Sessions repeats the same workload from a deterministic starting seed. */
export const ScenarioSchema = z
	.strictObject({
		world: SizeSchema.extend({
			spaces: z
				.int()
				.positive()
				.max(0xffff_ffff - Uids.home + 1),
			workersPerSpace: z.int().positive(),
		}).refine(
			({ width, height, workersPerSpace }) => workersPerSpace < width * height,
			"The home Board needs room for the Dispatcher beside the Workers.",
		),
		seed: GameRandomStateSchema,
		ticksPerCycle: z.int().min(Timing.jobTicks),
		restoreEveryTicks: z.int().positive(),
		cycles: z.int().positive().optional(),
		durationMs: TimerMsSchema,
		limits: LimitsSchema.omit({
			maxWallMs: true,
		}),
		reportEveryMs: TimerMsSchema,
		profile: z.boolean().default(false),
	})
	.refine(
		({ ticksPerCycle, restoreEveryTicks }) => restoreEveryTicks <= ticksPerCycle,
		"Every cycle must restore the Session at least once.",
	);

export type ScenarioSchema = typeof ScenarioSchema;
export namespace ScenarioSchema {
	export type Type = z.infer<ScenarioSchema>;
}
