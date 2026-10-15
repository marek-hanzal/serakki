import { S3Client } from "@aws-sdk/client-s3";
import { Effect } from "effect";
import { CatalogStorageSchema } from "../schema/CatalogStorageSchema";
import { PackCatalogError } from "../error/PackCatalogError";
import { readPackCatalogFx } from "./readPackCatalogFx";

/** Binds only operator-configured CDN roots to private, read-only storage clients. */
export const createStoragePackCatalogFx = Effect.fn("createStoragePackCatalogFx")(function* (
	input: unknown,
) {
	const sources = yield* Effect.try(() => CatalogStorageSchema.parse(input));
	const clients = new Map<
		string,
		{
			readonly s3: S3Client;
			readonly bucket: string;
		}
	>();
	for (const source of sources) {
		const url = yield* Effect.try(() => {
			const base = new URL(source.url);
			if (
				![
					"https:",
					"http:",
				].includes(base.protocol) ||
				base.username ||
				base.password ||
				base.search ||
				base.hash ||
				base.pathname !== "/"
			)
				throw new Error("Catalog storage requires a plain HTTP CDN origin.");
			if (clients.has(base.href)) throw new Error("Catalog storage origins must be unique.");
			return base.href;
		});
		const s3 = new S3Client({
			endpoint: source.endpoint,
			region: source.region,
			forcePathStyle: true,
			maxAttempts: 1,
			credentials: {
				accessKeyId: source.bucket,
				secretAccessKey: source.key,
			},
		});
		clients.set(url, {
			s3,
			bucket: source.bucket,
		});
	}
	return {
		readFx: (url: string) =>
			Effect.gen(function* () {
				const canonical = yield* Effect.try({
					try: () => new URL(url).href,
					catch: () =>
						new PackCatalogError({
							url,
							reason: "source",
							message: "Catalog source is invalid.",
						}),
				});
				const source = clients.get(canonical);
				if (source === undefined)
					return yield* Effect.fail(
						new PackCatalogError({
							url,
							reason: "source",
							message: "Catalog source is not configured.",
						}),
					);
				return yield* readPackCatalogFx({
					url: canonical,
					...source,
				});
			}),
	};
});
