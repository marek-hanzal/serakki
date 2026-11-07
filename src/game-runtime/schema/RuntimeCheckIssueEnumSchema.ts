import { z } from "zod";

/** The finite vocabulary of runtime invariant violations. */
export const RuntimeCheckIssueEnumSchema = z
	.enum({
		Inventory: "space:inventory",
		SpaceExecution: "space:execution",
		SpaceSimulationCursor: "space:simulation-cursor",
		AtmosphereState: "atmosphere:state",
		DuplicateJobId: "job:id:duplicate",
		JobOwnerMissing: "job:owner-missing",
		JobOwnerMultipleActive: "job:owner:multiple-active",
		JobLineMissing: "job:line-missing",
		JobQueueExceeded: "job:queue-exceeded",
		JobTimeInvalid: "job:time-invalid",
		DuplicateItemId: "item:id:duplicate",
		ItemSchedule: "item:schedule",
		CounterState: "item:counter",
		ReactionState: "item:reaction",
		LineSelectionLock: "line:selection-lock",
		DefaultLine: "line:default",
		LocationOccupied: "location:occupied",
		LocationUnavailable: "location:unavailable",
		CurrentPlaylistMissing: "music:playlist-missing",
	})
	.meta({
		id: "RuntimeCheckIssueEnumSchema",
		description: "The finite vocabulary of runtime invariant violations.",
	});

export type RuntimeCheckIssueEnumSchema = typeof RuntimeCheckIssueEnumSchema;

export namespace RuntimeCheckIssueEnumSchema {
	export type Type = z.infer<RuntimeCheckIssueEnumSchema>;
}
