import type { z } from "zod";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/**
 * One opaque optimistic-concurrency token for one live runtime item.
 */
export const RevisionSchema = RuntimeIdSchema.meta({
	id: "RevisionSchema",
	description: "An opaque optimistic-concurrency token for one live runtime item.",
});

export type RevisionSchema = typeof RevisionSchema;

export namespace RevisionSchema {
	export type Type = z.infer<RevisionSchema>;
}
