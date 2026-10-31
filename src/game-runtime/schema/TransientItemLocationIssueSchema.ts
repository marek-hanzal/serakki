import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeCheckIssueEnumSchema } from "./RuntimeCheckIssueEnumSchema";

/** An unpublished transformation location escaped into committed or hydrated runtime. */
export const TransientItemLocationIssueSchema = z
	.object({
		itemId: IdSchema,
		type: RuntimeCheckIssueEnumSchema.extract([
			"TransientItemLocation",
		]),
	})
	.strict()
	.meta({
		id: "TransientItemLocationIssueSchema",
	});
export type TransientItemLocationIssueSchema = typeof TransientItemLocationIssueSchema;
export namespace TransientItemLocationIssueSchema {
	export type Type = z.infer<TransientItemLocationIssueSchema>;
}
