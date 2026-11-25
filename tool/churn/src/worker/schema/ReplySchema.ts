import { z } from "zod";

const count = z.int().nonnegative();

/** Confirmed activity counts, latest verified world snapshot and worker process samples. */
export const ReplySchema = z.strictObject({
	rssBytes: count,
	cpuMs: z.number().nonnegative(),
	heapUsedBytes: count,
	tickMs: z.number().nonnegative().optional(),
	advanceMs: z.number().nonnegative().optional(),
	refineJobsBeforeMoves: count.optional(),
	materialRaceFirst: z
		.enum([
			"start-first",
			"move-first",
		])
		.optional(),
	world: z.strictObject({
		spaces: count,
		items: count,
		jobs: count,
	}),
	rollback: z
		.strictObject({
			rootItemId: count,
			retryJobId: count,
			laterReadyJobId: count,
			restoredInventories: count,
			restoredBoards: count,
			blockedSequence: count,
			retrySequence: count,
			expectedBlockedItemUid: count,
			outputItemUid: count,
			outputItemId: count,
		})
		.optional(),
	counts: z.strictObject({
		startupChecks: count,
		routingChecks: count,
		deadlineChecks: count,
		transportChecks: count,
		materialRaces: count,
		cycles: count,
		commands: count,
		publications: count,
		restores: count,
		inventories: count,
		jobsStarted: count,
		jobsCompleted: count,
		jobsCanceled: count,
		jobsDiscarded: count,
		inputsConsumed: count,
		jobOutputs: count,
		moves: count,
		merges: count,
		pinnedContacts: count,
		resetContacts: count,
		runWhileCycles: count,
		orderCycles: count,
		receiveCycles: count,
		intervalCycles: count,
		holdCycles: count,
		relocations: count,
		crossSpaceMoves: count,
		recycled: count,
		removedRoots: count,
		resets: count,
		rollbacks: count,
		boardRollbacks: count,
		boardPulses: count,
		occupancyProbes: count,
		populationBeforeMove: count,
		populationAfterMove: count,
		retries: count,
		sameTickDiscarded: count,
	}),
});

export type ReplySchema = typeof ReplySchema;
export namespace ReplySchema {
	export type Type = z.infer<ReplySchema>;
}
