import { AtmosphereStateBySpaceSchema } from "~/atmosphere/schema/AtmosphereStateBySpaceSchema";
import { SpaceUidByInstanceSchema } from "~/game-runtime/schema/SpaceUidByInstanceSchema";
import { z } from "zod";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { SpaceSimulationCursorSchema } from "~/game-tick/schema/SpaceSimulationCursorSchema";
import { CheatStateSchema } from "~/game-runtime/schema/CheatStateSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { JobSchema } from "~/production-job/schema/JobSchema";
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
		cheats: CheatStateSchema.describe("Persisted cheat switches for this exact Game save."),
		currentSpace: IdSchema.describe(
			"The persistent board space currently presented to the player.",
		),
		previousSpace: IdSchema.optional().describe(
			"The space last left by a committed navigation; absent before the first transition.",
		),
		currentPlaylistUid: IdSchema.optional().describe(
			"The active background playlist; absence means silence, independently of the configured default.",
		),
		spaceUidByInstance: SpaceUidByInstanceSchema,
		items: z.array(StateItemSchema),
		jobs: z.array(JobSchema),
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
