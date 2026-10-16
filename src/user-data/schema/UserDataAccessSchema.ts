import { z } from "zod";

/** Expiring read access to exactly one account's CDN directory. */
export const UserDataAccessSchema = z.strictObject({
	baseUrl: z.url(),
	prefix: z.string().startsWith("/").endsWith("/"),
	expiresAt: z.number().int().positive().safe(),
});

export type UserDataAccessSchema = typeof UserDataAccessSchema;

export namespace UserDataAccessSchema {
	export type Type = z.infer<UserDataAccessSchema>;
}
