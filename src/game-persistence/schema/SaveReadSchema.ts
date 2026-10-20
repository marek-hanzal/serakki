import type { z } from "zod";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { SaveKeySchema } from "~/game-persistence/schema/SaveKeySchema";

export const SaveReadSchema = SaveKeySchema.extend({
	slot: GameSaveSlotSchema.optional(),
});

export type SaveReadSchema = typeof SaveReadSchema;
export namespace SaveReadSchema {
	export type Type = z.infer<SaveReadSchema>;
}
