import { z } from "zod";
import { SaveKeySchema } from "~/game-persistence/schema/SaveKeySchema";

export const SaveRestoreSchema = SaveKeySchema.extend({
	bytes: z.instanceof(Uint8Array),
});

export type SaveRestoreSchema = typeof SaveRestoreSchema;
export namespace SaveRestoreSchema {
	export type Type = z.infer<SaveRestoreSchema>;
}
