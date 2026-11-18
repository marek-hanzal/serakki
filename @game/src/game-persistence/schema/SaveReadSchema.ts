import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { SaveKeySchema } from "~/game-persistence/schema/SaveKeySchema";

export const SaveReadSchema = SaveKeySchema.extend({
	slot: GameSaveSlotSchema.optional(),
});
