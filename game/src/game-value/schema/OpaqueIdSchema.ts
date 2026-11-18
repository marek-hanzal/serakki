import { z } from "zod";

/** External package/project identities and transport tokens do not use a project's UID counter. */
export const OpaqueIdSchema = z.string().min(1, "ID is required.").meta({
	id: "OpaqueIdSchema",
	description: "A non-empty opaque external identity or transport token.",
});

export type OpaqueIdSchema = typeof OpaqueIdSchema;

export namespace OpaqueIdSchema {
	export type Type = z.infer<OpaqueIdSchema>;
}
