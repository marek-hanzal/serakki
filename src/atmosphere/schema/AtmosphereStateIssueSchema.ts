import { z } from "zod";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

export const AtmosphereStateIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"AtmosphereState",
		]),
		space: NonNegativeIntegerSchema,
	})
	.strict()
	.meta({
		id: "AtmosphereStateIssueSchema",
		description: "An atmosphere override refers to a missing Space or environment.",
	});
export type AtmosphereStateIssueSchema = typeof AtmosphereStateIssueSchema;
export namespace AtmosphereStateIssueSchema {
	export type Type = z.infer<AtmosphereStateIssueSchema>;
}
