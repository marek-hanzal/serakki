import { SpaceExecutionStateSchema } from "~/space/schema/SpaceExecutionStateSchema";
import { AtmosphereStateBySpaceSchema } from "~/atmosphere/schema/AtmosphereStateBySpaceSchema";
import { SpaceUidByInstanceSchema } from "~/game-runtime/schema/SpaceUidByInstanceSchema";
import { z } from "zod";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { SpaceSimulationCursorSchema } from "~/game-tick/schema/SpaceSimulationCursorSchema";
import { CheatStateSchema } from "~/game-runtime/schema/CheatStateSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { JobQueueRequestSchema } from "~/production-job/schema/JobQueueRequestSchema";
import { JobSchema } from "~/production-job/schema/JobSchema";
import { DefaultProductionByOwnerItemIdSchema } from "~/production-job/schema/DefaultProductionByOwnerItemIdSchema";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
export const StateSchema = z
	.object({
		time: GameTimeSchema,
		spaceSimulationCursor: SpaceSimulationCursorSchema.optional(),
		atmosphereBySpace: AtmosphereStateBySpaceSchema.optional(),
		entrySeen: z
			.boolean()
			.optional()
			.describe(
				"Whether this exact save has acknowledged its Game entry; omission means unseen.",
			),
		simpleMode: z
			.boolean()
			.optional()
			.describe("Simple mode for this exact save; omission means disabled."),
		cheats: CheatStateSchema.describe("Persisted cheat switches for this exact Game save."),
		currentSpace: IdSchema.describe(
			"The persistent board space currently presented to the player.",
		),
		previousSpace: IdSchema.optional().describe(
			"The space last left by a committed navigation; absent before the first transition.",
		),
		currentPlaylistUid: IdSchema.optional().describe(
			"The active named background playlist; absence selects the global Music playlist.",
		),
		spaceUidByInstance: SpaceUidByInstanceSchema,
		spaceExecutionByInstance: z.record(IdSchema, SpaceExecutionStateSchema).optional(),
		items: z.array(StateItemSchema),
		jobs: z.array(JobSchema),
		jobQueue: z.array(JobQueueRequestSchema),
		defaultProductionByOwnerItemId: DefaultProductionByOwnerItemIdSchema.optional(),
	})
	.strict()
	.meta({
		id: "StateSchema",
		description: "Serializable gameplay state.",
	});
export type StateSchema = typeof StateSchema;
export namespace StateSchema {
	export type Type = z.infer<StateSchema>;
}
