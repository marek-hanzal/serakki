import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";

export const AtmosphereStateIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"AtmosphereState",
		]),
		space: RuntimeIdSchema,
	})
	.strict()
	.meta({
		id: "AtmosphereStateIssueSchema",
		description: "An atmosphere override refers to a missing Space or environment.",
	});
