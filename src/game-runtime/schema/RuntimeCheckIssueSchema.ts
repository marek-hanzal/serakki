import { SpaceExecutionIssueSchema } from "~/space/schema/SpaceExecutionIssueSchema";
import { SpaceSimulationCursorIssueSchema } from "~/game-tick/schema/SpaceSimulationCursorIssueSchema";
import { AtmosphereStateIssueSchema } from "~/atmosphere/schema/AtmosphereStateIssueSchema";
import { CounterStateIssueSchema } from "~/counter/schema/CounterStateIssueSchema";
import { ReactionStateIssueSchema } from "~/reaction/schema/ReactionStateIssueSchema";
import { InventoryIssueSchema } from "~/space/schema/InventoryIssueSchema";
import { z } from "zod";
import { LineSelectionStateIssueSchema } from "~/production-line/schema/LineSelectionStateIssueSchema";
import { ItemScheduleIssueSchema } from "~/item-schedule/schema/ItemScheduleIssueSchema";

import { DuplicateJobIdIssueSchema } from "~/production-job/schema/DuplicateJobIdIssueSchema";
import { JobLineMissingIssueSchema } from "~/production-job/schema/JobLineMissingIssueSchema";
import { JobOwnerMissingIssueSchema } from "~/production-job/schema/JobOwnerMissingIssueSchema";
import { JobOwnerMultipleActiveIssueSchema } from "~/production-job/schema/JobOwnerMultipleActiveIssueSchema";
import { JobQueueExceededIssueSchema } from "~/production-job/schema/JobQueueExceededIssueSchema";
import { JobTimeInvalidIssueSchema } from "~/production-job/schema/JobTimeInvalidIssueSchema";
import { DuplicateItemIdIssueSchema } from "./DuplicateItemIdIssueSchema";
import { LocationOccupiedIssueSchema } from "./LocationOccupiedIssueSchema";
import { LocationUnavailableIssueSchema } from "./LocationUnavailableIssueSchema";
import { DefaultLineIssueSchema } from "~/production-job/schema/DefaultLineIssueSchema";
import { CurrentPlaylistMissingIssueSchema } from "./CurrentPlaylistMissingIssueSchema";

/**
 * One explicitly reported runtime invariant violation.
 */
export const RuntimeCheckIssueSchema = z
	.discriminatedUnion("type", [
		LineSelectionStateIssueSchema,
		CounterStateIssueSchema,
		ReactionStateIssueSchema,
		InventoryIssueSchema,
		SpaceExecutionIssueSchema,
		SpaceSimulationCursorIssueSchema,
		AtmosphereStateIssueSchema,
		DuplicateJobIdIssueSchema,
		JobOwnerMissingIssueSchema,
		JobOwnerMultipleActiveIssueSchema,
		JobLineMissingIssueSchema,
		JobQueueExceededIssueSchema,
		JobTimeInvalidIssueSchema,
		DuplicateItemIdIssueSchema,
		ItemScheduleIssueSchema,
		DefaultLineIssueSchema,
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
