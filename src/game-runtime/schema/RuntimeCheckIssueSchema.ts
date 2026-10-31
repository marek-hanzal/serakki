import { AtmosphereStateIssueSchema } from "~/atmosphere/schema/AtmosphereStateIssueSchema";
import { InventoryIssueSchema } from "~/space/schema/InventoryIssueSchema";
import { z } from "zod";
import { ItemScheduleIssueSchema } from "~/item-schedule/schema/ItemScheduleIssueSchema";

import { DeliveryTargetIssueSchema } from "~/production-delivery/schema/DeliveryTargetIssueSchema";
import { DuplicateJobIdIssueSchema } from "~/line-execution/schema/DuplicateJobIdIssueSchema";
import { JobLineMissingIssueSchema } from "~/line-execution/schema/JobLineMissingIssueSchema";
import { JobTerminalCauseInvalidIssueSchema } from "~/line-execution/schema/JobTerminalCauseInvalidIssueSchema";
import { JobOwnerMissingIssueSchema } from "~/line-execution/schema/JobOwnerMissingIssueSchema";
import { JobOwnerMultipleActiveIssueSchema } from "~/line-execution/schema/JobOwnerMultipleActiveIssueSchema";
import { JobOwnerNotOnGridIssueSchema } from "~/line-execution/schema/JobOwnerNotOnGridIssueSchema";
import { JobDetachedOwnerInvalidIssueSchema } from "~/line-execution/schema/JobDetachedOwnerInvalidIssueSchema";
import { JobQueueExceededIssueSchema } from "~/line-execution/schema/JobQueueExceededIssueSchema";
import { JobConsumedMaterialStateIssueSchema } from "~/line-execution/schema/JobConsumedMaterialStateIssueSchema";
import { JobMaterialInputIssueSchema } from "~/line-execution/schema/JobMaterialInputIssueSchema";
import { JobMaterialOrphanIssueSchema } from "~/line-execution/schema/JobMaterialOrphanIssueSchema";
import { JobTimeInvalidIssueSchema } from "~/line-execution/schema/JobTimeInvalidIssueSchema";
import { InputCapacityExceededIssueSchema } from "~/production-input/schema/InputCapacityExceededIssueSchema";
import { InputLineMissingIssueSchema } from "~/production-input/schema/InputLineMissingIssueSchema";
import { InputOwnerMissingIssueSchema } from "~/production-input/schema/InputOwnerMissingIssueSchema";
import { InputSelectorMismatchIssueSchema } from "~/production-input/schema/InputSelectorMismatchIssueSchema";
import { InputSlotInvalidIssueSchema } from "~/production-input/schema/InputSlotInvalidIssueSchema";
import { DuplicateItemIdIssueSchema } from "./DuplicateItemIdIssueSchema";
import { ItemOwnershipCycleIssueSchema } from "./ItemOwnershipCycleIssueSchema";
import { ItemStackIssueSchema } from "./ItemStackIssueSchema";
import { ItemUnitsIssueSchema } from "./ItemUnitsIssueSchema";
import { LocationOccupiedIssueSchema } from "./LocationOccupiedIssueSchema";
import { LocationUnavailableIssueSchema } from "./LocationUnavailableIssueSchema";
import { DefaultLineIssueSchema } from "~/line-execution/schema/DefaultLineIssueSchema";
import { LineInputClosedIssueSchema } from "~/line-execution/schema/LineInputClosedIssueSchema";
import { CurrentPlaylistMissingIssueSchema } from "./CurrentPlaylistMissingIssueSchema";

/**
 * One explicitly reported runtime invariant violation.
 */
export const RuntimeCheckIssueSchema = z
	.discriminatedUnion("type", [
		InventoryIssueSchema,
		AtmosphereStateIssueSchema,
		DuplicateJobIdIssueSchema,
		JobOwnerMissingIssueSchema,
		JobOwnerMultipleActiveIssueSchema,
		JobOwnerNotOnGridIssueSchema,
		JobDetachedOwnerInvalidIssueSchema,
		JobLineMissingIssueSchema,
		JobTerminalCauseInvalidIssueSchema,
		JobQueueExceededIssueSchema,
		JobTimeInvalidIssueSchema,
		JobMaterialOrphanIssueSchema,
		JobMaterialInputIssueSchema,
		JobConsumedMaterialStateIssueSchema,
		DuplicateItemIdIssueSchema,
		ItemOwnershipCycleIssueSchema,
		ItemStackIssueSchema,
		ItemUnitsIssueSchema,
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
