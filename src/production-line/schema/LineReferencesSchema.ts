import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** A consumer's ordered candidate pool; definition weights already control selection bias. */
export const LineReferencesSchema = z
	.array(IdSchema)
	.refine((uids) => new Set(uids).size === uids.length, {
		message: "Choose each Line only once.",
	})
	.meta({
		id: "LineReferencesSchema",
		uniqueItems: true,
	});
export type LineReferencesSchema = typeof LineReferencesSchema;
export namespace LineReferencesSchema {
	export type Type = z.infer<LineReferencesSchema>;
}
