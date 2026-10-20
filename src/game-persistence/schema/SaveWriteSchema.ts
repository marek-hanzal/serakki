import { z } from "zod";
import { SaveKeySchema } from "~/game-persistence/schema/SaveKeySchema";

export const SaveWriteSchema = SaveKeySchema.extend({
	slot: z
		.enum([
			"current",
			"manual",
		])
		.optional(),
	bytes: z.instanceof(Uint8Array),
});

export type SaveWriteSchema = typeof SaveWriteSchema;
export namespace SaveWriteSchema {
	export type Type = z.infer<SaveWriteSchema>;
}
