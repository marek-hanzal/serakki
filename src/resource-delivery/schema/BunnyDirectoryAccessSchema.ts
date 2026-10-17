import { z } from "zod";

/** Expiring read access to exactly one admitted CDN directory. Expiry is Unix seconds. */
export const BunnyDirectoryAccessSchema = z.strictObject({
	baseUrl: z.url(),
	prefix: z.string().startsWith("/").endsWith("/"),
	expiresAt: z.number().int().positive().safe(),
});
export type BunnyDirectoryAccessSchema = typeof BunnyDirectoryAccessSchema;
export namespace BunnyDirectoryAccessSchema {
	export type Type = z.infer<BunnyDirectoryAccessSchema>;
}
