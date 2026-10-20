import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const SaveKeySchema = z.strictObject({
	packageId: IdSchema,
});

export type SaveKeySchema = typeof SaveKeySchema;
export namespace SaveKeySchema {
	export type Type = z.infer<SaveKeySchema>;
}
