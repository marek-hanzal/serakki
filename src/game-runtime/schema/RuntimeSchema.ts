import { AtmosphereStateBySpaceSchema } from "~/atmosphere/schema/AtmosphereStateBySpaceSchema";
import { SpaceUidByInstanceSchema } from "~/game-runtime/schema/SpaceUidByInstanceSchema";
import { z } from "zod";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { SpaceSimulationCursorSchema } from "~/game-tick/schema/SpaceSimulationCursorSchema";

import { CheatStateSchema } from "~/game-runtime/schema/CheatStateSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { JobSchema } from "~/production-job/schema/JobSchema";
import { RuntimeItemSchema } from "./RuntimeItemSchema";

/** Canonical loaded gameplay state for one exact persisted Game. */
export const RuntimeSchema = z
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
		cheats: CheatStateSchema.describe(
			"Persisted cheat switches owned by this exact loaded Game.",
		),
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
		items: z
			.array(RuntimeItemSchema)
			.describe("Every hydrated live item currently owned by the runtime."),
		jobs: z
			.array(JobSchema)
			.describe("Every active product-line run currently owned by the runtime."),
	})
	.strict()
	.meta({
		id: "RuntimeSchema",
		description: "The canonical loaded runtime state value.",
	});
export type RuntimeSchema = typeof RuntimeSchema;
export namespace RuntimeSchema {
	export type Type = z.infer<RuntimeSchema>;
}
