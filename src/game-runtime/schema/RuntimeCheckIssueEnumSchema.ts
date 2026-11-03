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
		JobOwnerNotOnGrid: "job:owner-not-on-grid",
		JobLineMissing: "job:line-missing",
		JobQueueExceeded: "job:queue-exceeded",
		JobTimeInvalid: "job:time-invalid",
		JobMaterialOrphan: "job:material-orphan",
		JobMaterialInput: "job:material-input",
		JobMaterialQuantity: "job:material-quantity",
		JobConsumedMaterialState: "job:consumed-material-state",
		DuplicateItemId: "item:id:duplicate",
		ItemOwnershipCycle: "item:ownership-cycle",
		ItemSchedule: "item:schedule",
		CounterState: "item:counter",
		ReactionState: "item:reaction",
		LineSelectionLock: "line:selection-lock",
		InputOwnerMissing: "input:owner-missing",
		InputLineMissing: "input:line-missing",
		InputSlotInvalid: "input:slot-invalid",
		InputSelectorMismatch: "input:selector-mismatch",
		InputCapacityExceeded: "input:capacity-exceeded",
		DefaultLine: "line:default",
		LineInputClosed: "line:input-closed",
		DeliveryTarget: "delivery:target",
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
