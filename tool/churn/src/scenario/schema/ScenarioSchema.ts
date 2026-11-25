import { z } from "zod";
import { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { TimerMsSchema } from "../../../../engine-run/src/timer/schema/TimerMsSchema";
import { LimitsSchema } from "../../../../engine-run/src/worker/schema/LimitsSchema";
import { Uids } from "../../world/constant/Uids";

/** A repeated batch of construction, scheduled motion, production and teardown. */
export const ScenarioSchema = z
	.strictObject({
		world: SizeSchema.extend({
			width: SizeSchema.shape.width.min(3),
			globalSpaces: z
				.int()
				.positive()
				.max(0xffff_ffff - Uids.firstGlobal + 1),
			rootsPerGlobal: z.int().positive(),
			inventoryDepth: z.int().positive(),
			producersPerInventory: z.int().positive(),
			movePairs: z.int().positive(),
		}),
		production: z.strictObject({
			billetsPerJob: z.int().positive(),
			shipmentsPerJob: z.int().positive(),
			cancelEvery: z.int().min(2),
		}),
		rollbackBoards: z.int().nonnegative().default(0),
		seed: GameRandomStateSchema,
		scheduleSeed: z
			.int()
			.min(0)
			.max(0xffff_ffff)
			.optional()
			.describe(
				"Chooses the Refine probe moves and material race order independently of the game seed.",
			),
		durationMs: TimerMsSchema,
		cycles: z.int().positive().optional(),
		restoreAtCycle: z
			.int()
			.positive()
			.optional()
			.describe("Rebuild the live Session before the retry in this one-based cycle."),
		limits: LimitsSchema.omit({
			maxWallMs: true,
		}),
		reportEveryMs: TimerMsSchema,
		profile: z.boolean().default(false),
	})
	.superRefine(({ world, production, rollbackBoards, cycles, restoreAtCycle }, context) => {
		if (cycles !== undefined && restoreAtCycle !== undefined && restoreAtCycle > cycles)
			context.addIssue({
				code: "custom",
				path: [
					"restoreAtCycle",
				],
				message: "Restore must happen within the requested cycles.",
			});
		const { width, height, movePairs, producersPerInventory: producers, rootsPerGlobal } = world;
		const cells = width * height;
		const stockCells = width * (height - movePairs * 3);
		const { billetsPerJob, shipmentsPerJob } = production;
		if (rollbackBoards >= world.globalSpaces)
			context.addIssue({
				code: "custom",
				path: [
					"rollbackBoards",
				],
				message: "Leave one warehouse outside the reset batch for the blocked Job.",
			});
		if (stockCells < 1 + 3 * producers)
			context.addIssue({
				code: "custom",
				path: [
					"world",
				],
				message:
					"Leave three rows per Move pair plus cells for the holder, producers and two payments each.",
			});
		const fullInventory = 1 + movePairs + producers * (2 + billetsPerJob + shipmentsPerJob);
		const fullGlobal = rootsPerGlobal * (1 + producers * shipmentsPerJob);
		if (Math.max(fullInventory, fullGlobal) >= cells)
			context.addIssue({
				code: "custom",
				path: [
					"production",
				],
				message: "Leave at least one empty cell after all local and parent outputs.",
			});
	});

export type ScenarioSchema = typeof ScenarioSchema;
export namespace ScenarioSchema {
	export type Type = z.infer<ScenarioSchema>;
}
