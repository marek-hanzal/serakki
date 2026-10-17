import { z } from "zod";

/** One expiring S3 operation; prefix lets listings return account-relative paths. */
export const RemoteFileAccessSchema = z.strictObject({
	url: z.url(),
	method: z.enum([
		"GET",
		"PUT",
		"DELETE",
		"HEAD",
	]),
	prefix: z.string().min(1).endsWith("/"),
	expiresAt: z.number().int().nonnegative(),
});

export type RemoteFileAccessSchema = typeof RemoteFileAccessSchema;
export namespace RemoteFileAccessSchema {
	export type Type = z.infer<RemoteFileAccessSchema>;
}
