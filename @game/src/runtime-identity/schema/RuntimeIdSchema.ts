import { z } from "zod";

/** One independently issued session identity; the allocator never rewinds with a world draft. */
export const RuntimeIdSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).meta({
	id: "RuntimeIdSchema",
	description:
		"A positive exact runtime identity shared by Item, Job, revision, hold and Space issuers.",
});

export type RuntimeIdSchema = typeof RuntimeIdSchema;

export namespace RuntimeIdSchema {
	export type Type = z.infer<RuntimeIdSchema>;
}
