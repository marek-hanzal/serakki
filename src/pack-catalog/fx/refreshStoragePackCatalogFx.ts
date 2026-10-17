import { PutObjectCommand } from "@aws-sdk/client-s3";
import { Effect } from "effect";
import { CatalogStorageSchema } from "../schema/CatalogStorageSchema";
import { createStoragePackCatalogFx } from "./createStoragePackCatalogFx";
import { createPackStorageClientFx } from "./createPackStorageClientFx";

/** Each refresh admits every current source with a fresh reader before replacing any public projection. */
export const refreshStoragePackCatalogFx = Effect.fn("refreshStoragePackCatalogFx")(function* (
	storage: unknown,
) {
	const sources = yield* Effect.try(() => CatalogStorageSchema.nonempty().parse(storage));
	const catalog = yield* createStoragePackCatalogFx(sources);
	const publications = yield* Effect.forEach(sources, (source) =>
		catalog.readFx(source.url).pipe(
			Effect.map((projection) => ({
				source,
				body: JSON.stringify(projection),
				url: new URL("catalog/games.json", projection.url).href,
			})),
		),
	);
	for (const { source, body } of publications) {
		const s3 = yield* createPackStorageClientFx(source);
		yield* Effect.tryPromise((signal) =>
			s3.send(
				new PutObjectCommand({
					Bucket: source.bucket,
					Key: "catalog/games.json",
					Body: body,
					ContentType: "application/json; charset=utf-8",
					CacheControl: "public, max-age=60",
				}),
				{
					abortSignal: AbortSignal.any([
						signal,
						AbortSignal.timeout(30_000),
					]),
				},
			),
		);
	}
	return publications.map(({ url }) => url);
});
