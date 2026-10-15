import { z } from "zod";

/** Private CDN-to-storage binding; channel identity is intentionally absent. */
export const CatalogStorageSchema = z.array(
	z.strictObject({
		url: z.url(),
		endpoint: z.url(),
		region: z.string().min(1),
		bucket: z.string().min(1),
		key: z.string().min(1),
	}),
);

export type CatalogStorageSchema = typeof CatalogStorageSchema;
export namespace CatalogStorageSchema {
	export type Type = z.infer<CatalogStorageSchema>;
}
