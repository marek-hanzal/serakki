import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** A weighted choice belongs to one consumer's pool, independently of the shared definition. */
export const LineReferenceSchema = z
	.strictObject({
		lineUid: IdSchema.describe("The exact local Line definition in this candidate pool."),
		weight: z
			.number()
			.int()
			.min(1)
			.max(999)
			.default(1)
			.describe(
				"Relative chance among this consumer's eligible Lines. A weight of 3 is three times as likely as 1.",
			),
	})
	.meta({
		id: "LineReferenceSchema",
	});
export type LineReferenceSchema = typeof LineReferenceSchema;
export namespace LineReferenceSchema {
	export type Type = z.infer<LineReferenceSchema>;
}
