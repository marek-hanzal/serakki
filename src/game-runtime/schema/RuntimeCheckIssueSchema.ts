import { SpaceExecutionIssueSchema } from "~/space/schema/SpaceExecutionIssueSchema";
import { AtmosphereStateIssueSchema } from "~/atmosphere/schema/AtmosphereStateIssueSchema";
import { CounterStateIssueSchema } from "~/counter/schema/CounterStateIssueSchema";
import { ReactionStateIssueSchema } from "~/reaction/schema/ReactionStateIssueSchema";
import { InventoryIssueSchema } from "~/space/schema/InventoryIssueSchema";
import { z } from "zod";
import { ItemScheduleIssueSchema } from "~/item-schedule/schema/ItemScheduleIssueSchema";

import { DeliveryTargetIssueSchema } from "~/production-delivery/schema/DeliveryTargetIssueSchema";
import { DuplicateJobIdIssueSchema } from "~/production-job/schema/DuplicateJobIdIssueSchema";
import { JobLineMissingIssueSchema } from "~/production-job/schema/JobLineMissingIssueSchema";
import { JobOwnerMissingIssueSchema } from "~/production-job/schema/JobOwnerMissingIssueSchema";
import { JobOwnerMultipleActiveIssueSchema } from "~/production-job/schema/JobOwnerMultipleActiveIssueSchema";
import { JobOwnerNotOnGridIssueSchema } from "~/production-job/schema/JobOwnerNotOnGridIssueSchema";
import { TransientItemLocationIssueSchema } from "./TransientItemLocationIssueSchema";
import { JobQueueExceededIssueSchema } from "~/production-job/schema/JobQueueExceededIssueSchema";
import { JobConsumedMaterialStateIssueSchema } from "~/production-job/schema/JobConsumedMaterialStateIssueSchema";
import { JobMaterialInputIssueSchema } from "~/production-job/schema/JobMaterialInputIssueSchema";
import { JobMaterialQuantityIssueSchema } from "~/production-job/schema/JobMaterialQuantityIssueSchema";
import { JobMaterialOrphanIssueSchema } from "~/production-job/schema/JobMaterialOrphanIssueSchema";
import { JobTimeInvalidIssueSchema } from "~/production-job/schema/JobTimeInvalidIssueSchema";
import { InputCapacityExceededIssueSchema } from "~/production-input/schema/InputCapacityExceededIssueSchema";
import { InputLineMissingIssueSchema } from "~/production-input/schema/InputLineMissingIssueSchema";
import { InputOwnerMissingIssueSchema } from "~/production-input/schema/InputOwnerMissingIssueSchema";
import { InputSelectorMismatchIssueSchema } from "~/production-input/schema/InputSelectorMismatchIssueSchema";
import { InputSlotInvalidIssueSchema } from "~/production-input/schema/InputSlotInvalidIssueSchema";
import { DuplicateItemIdIssueSchema } from "./DuplicateItemIdIssueSchema";
import { ItemOwnershipCycleIssueSchema } from "./ItemOwnershipCycleIssueSchema";
import { ItemStackIssueSchema } from "./ItemStackIssueSchema";
import { LocationOccupiedIssueSchema } from "./LocationOccupiedIssueSchema";
import { LocationUnavailableIssueSchema } from "./LocationUnavailableIssueSchema";
import { DefaultLineIssueSchema } from "~/production-job/schema/DefaultLineIssueSchema";
import { LineInputClosedIssueSchema } from "~/production-job/schema/LineInputClosedIssueSchema";
import { CurrentPlaylistMissingIssueSchema } from "./CurrentPlaylistMissingIssueSchema";

/**
 * One explicitly reported runtime invariant violation.
 */
export const RuntimeCheckIssueSchema = z
	.discriminatedUnion("type", [
		CounterStateIssueSchema,
		ReactionStateIssueSchema,
		InventoryIssueSchema,
		SpaceExecutionIssueSchema,
		AtmosphereStateIssueSchema,
		DuplicateJobIdIssueSchema,
		JobOwnerMissingIssueSchema,
		JobOwnerMultipleActiveIssueSchema,
		JobOwnerNotOnGridIssueSchema,
		TransientItemLocationIssueSchema,
		JobLineMissingIssueSchema,
		JobQueueExceededIssueSchema,
		JobTimeInvalidIssueSchema,
		JobMaterialOrphanIssueSchema,
		JobMaterialInputIssueSchema,
		JobMaterialQuantityIssueSchema,
		JobConsumedMaterialStateIssueSchema,
		DuplicateItemIdIssueSchema,
		ItemOwnershipCycleIssueSchema,
		ItemStackIssueSchema,
		ItemScheduleIssueSchema,
		InputOwnerMissingIssueSchema,
		InputLineMissingIssueSchema,
		InputSlotInvalidIssueSchema,
		InputSelectorMismatchIssueSchema,
		InputCapacityExceededIssueSchema,
		DefaultLineIssueSchema,
		LineInputClosedIssueSchema,
		DeliveryTargetIssueSchema,
		LocationOccupiedIssueSchema,
		LocationUnavailableIssueSchema,
		CurrentPlaylistMissingIssueSchema,
	])
	.meta({
		id: "RuntimeCheckIssueSchema",
		description: "One explicitly reported runtime invariant violation.",
	});

export type RuntimeCheckIssueSchema = typeof RuntimeCheckIssueSchema;

export namespace RuntimeCheckIssueSchema {
	export type Type = z.infer<RuntimeCheckIssueSchema>;
}
