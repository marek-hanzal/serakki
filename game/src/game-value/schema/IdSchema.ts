import { z } from "zod";

/**
 * Stable project-owned UID. Allocation belongs to the project repository;
 * array positions, display text and runtime identities are separate values.
 */
export const IdSchema = z.number().int().min(1).max(0xffff_ffff).meta({
	id: "IdSchema",
	description: "A positive 32-bit project-owned UID; zero is reserved.",
});

export type IdSchema = typeof IdSchema;

export namespace IdSchema {
	export type Type = z.infer<IdSchema>;
}
