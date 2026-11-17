import { z } from "zod";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { CheatStateSchema } from "~/game-runtime/schema/CheatStateSchema";

/** O(1) native authority for origin admission and lifecycle; no Items or world mirror cross here. */
export const EngineWorkerContextSchema = z.strictObject({
	readSequence: NonNegativeIntegerSchema,
	identityCursor: NonNegativeIntegerSchema,
	projectionSequence: NonNegativeIntegerSchema,
	session: z.strictObject({
		worldTime: GameTimeSchema,
		currentSpace: RuntimeIdSchema,
		currentSpaceUid: IdSchema,
		currentPlaylistUid: IdSchema.nullable(),
		entrySeen: z.boolean(),
		cheats: CheatStateSchema.extend({
			enabled: z.boolean(),
		}),
	}),
	boardEpoch: NonNegativeIntegerSchema,
	detail: z.strictObject({
		watchId: NonNegativeIntegerSchema.nullable(),
		ownerItemId: RuntimeIdSchema.nullable(),
	}),
	population: z.strictObject({
		items: NonNegativeIntegerSchema,
		jobs: NonNegativeIntegerSchema,
		initializedSpaces: NonNegativeIntegerSchema,
	}),
});
export type EngineWorkerContextSchema = typeof EngineWorkerContextSchema;
export namespace EngineWorkerContextSchema {
	export type Type = z.infer<EngineWorkerContextSchema>;
}
