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
		simpleMode: z
			.boolean()
			.optional()
			.describe("Simple mode for this exact save; omission means disabled."),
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
			"The active named background playlist; absence selects the global Music playlist.",
		),
		spaceUidByInstance: SpaceUidByInstanceSchema,
		spaceExecutionByInstance: z.record(IdSchema, SpaceExecutionStateSchema).optional(),
		items: z
			.array(RuntimeItemSchema)
			.describe("Every hydrated live item currently owned by the runtime."),
		jobs: z
			.array(JobSchema)
			.describe("Every active product-line run currently owned by the runtime."),
		jobQueue: z
			.array(JobQueueRequestSchema)
			.describe("Pending line-start requests in accepted intent order."),
		defaultProductionByOwnerItemId: DefaultProductionByOwnerItemIdSchema.describe(
			"Save-backed default product line selected for exact live owner identities.",
		),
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
