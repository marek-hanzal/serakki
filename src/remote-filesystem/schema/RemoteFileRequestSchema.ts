import { z } from "zod";

const isRelativePathFn = (path: string): boolean =>
	!/[\\\u0000-\u001f\u007f]/.test(path) &&
	path.split("/").every((segment) => segment !== "." && segment !== "..") &&
	!path.startsWith("/") &&
	!path.includes("//");

const pathSchema = z
	.string()
	.min(1)
	.max(1024)
	.refine(isRelativePathFn)
	.refine((path) => !path.endsWith("/"));
const prefixSchema = z.string().max(1024).refine(isRelativePathFn);

/** Signing accepts operation metadata only; account identity comes from live admission. */
export const RemoteFileRequestSchema = z.discriminatedUnion("action", [
	z.strictObject({
		action: z.literal("read"),
		path: pathSchema,
	}),
	z.strictObject({
		action: z.literal("write"),
		path: pathSchema,
		size: z
			.number()
			.int()
			.nonnegative()
			.max(256 * 1024 * 1024),
		contentType: z
			.string()
			.min(1)
			.max(256)
			.regex(/^[\x20-\x7e]+$/)
			.optional(),
	}),
	z.strictObject({
		action: z.literal("remove"),
		path: pathSchema,
	}),
	z.strictObject({
		action: z.literal("stat"),
		path: pathSchema,
	}),
	z.strictObject({
		action: z.literal("list"),
		path: prefixSchema,
		continuationToken: z.string().min(1).max(8192).optional(),
	}),
]);

export type RemoteFileRequestSchema = typeof RemoteFileRequestSchema;
export namespace RemoteFileRequestSchema {
	export type Type = z.infer<RemoteFileRequestSchema>;
}
