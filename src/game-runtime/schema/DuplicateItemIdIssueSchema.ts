import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";

import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";

/**
 * Multiple live items share one stable runtime identity.
 */
export const DuplicateItemIdIssueSchema = z
	.object({
		itemId: RuntimeIdSchema.describe("The duplicated live item identity."),
		type: RuntimeCheckIssueEnumSchema.extract([
			"DuplicateItemId",
		]),
	})
	.strict()
	.meta({
		id: "DuplicateItemIdIssueSchema",
		description: "Multiple live items share one stable runtime identity.",
	});

export type DuplicateItemIdIssueSchema = typeof DuplicateItemIdIssueSchema;

export namespace DuplicateItemIdIssueSchema {
	export type Type = z.infer<DuplicateItemIdIssueSchema>;
}
