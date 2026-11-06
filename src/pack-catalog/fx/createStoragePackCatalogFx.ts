import type { S3Client } from "@aws-sdk/client-s3";
import { type Cause, Effect, Exit } from "effect";
import { CatalogStorageSchema } from "../schema/CatalogStorageSchema";
import { PackCatalogError } from "../error/PackCatalogError";
import { readStoragePackSourceFx } from "./readStoragePackSourceFx";
import { readStorageGamePackFx } from "./readStorageGamePackFx";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { StoragePackCatalog } from "../service/StoragePackCatalog";
import { PackCatalogSchema } from "../schema/PackCatalogSchema";
import { readGamePackCoverFn } from "~/game-pack/fn/readGamePackCoverFn";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";
import { readStoragePackPrefixesFx } from "./readStoragePackPrefixesFx";
import { createPackStorageClientFx } from "./createPackStorageClientFx";
import { readPackTitleTranslationsFn } from "~/pack-translation/fn/readPackTitleTranslationsFn";

/** Owns scoped private, read-only storage clients for operator-configured CDN roots. */
export const createStoragePackCatalogFx = Effect.fn("createStoragePackCatalogFx")(function* (
	input: unknown,
) {
	const sources = yield* Effect.try(() => CatalogStorageSchema.parse(input));
	// SDK pagination invokes JavaScript callbacks outside the caller's Effect root.
	const runPromiseFn = Effect.runPromiseWith(yield* Effect.context());
	const clients = new Map<
		string,
		{
			readonly s3: S3Client;
			readonly bucket: string;
			readonly readPrefixesFx: Effect.Effect<readonly string[], Cause.UnknownError>;
		}
	>();
	for (const source of sources) {
		const url = yield* Effect.try(() => {
			const base = new URL(source.url);
			if (
				// biome-ignore lint/plugin/review-long-condition: Storage binding accepts an origin only. Protocol, credentials, query, fragment and path all constrain the same URL.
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
		const s3 = yield* createPackStorageClientFx(source);
		s3.middlewareStack.add(
			(nextFn, context) => async (args) => {
				if (context.commandName !== "ListObjectsV2Command") return nextFn(args);
				const result = await runPromiseFn(
					measureCloudOperationFx(
						"bunny.s3.list",
						Effect.tryPromise({
							try: () => nextFn(args),
							catch: (cause) => cause,
						}),
					).pipe(Effect.result),
				);
				if (result._tag === "Failure") throw result.failure;
				return result.success;
			},
			{
				step: "initialize",
				name: "serakkiCatalogListTiming",
			},
		);
		clients.set(url, {
			s3,
			bucket: source.bucket,
			// Membership may lag; every channel descriptor and current manifest remains a fresh read.
			readPrefixesFx: yield* Effect.cachedWithTTL(
				readStoragePackPrefixesFx(s3, source.bucket),
				(exit) => (Exit.isSuccess(exit) ? "1 hour" : 0),
			),
		});
	}
	const resolveSourceFx = (url: string) =>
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
			return {
				url: canonical,
				...source,
			};
		});
	const readSourceFx = (
		url: string,
		projects?: {
			readonly include?: readonly string[];
			readonly exclude?: readonly string[];
		},
	) =>
		resolveSourceFx(url).pipe(
			Effect.flatMap((source) =>
				readStoragePackSourceFx({
					...source,
					projects,
				}),
			),
		);
	return {
		sources: [
			...clients.keys(),
		],
		readSourceFx,
		readProjectFx: (url: string, projectId: string) =>
			resolveSourceFx(url).pipe(
				Effect.flatMap((source) =>
					Effect.gen(function* () {
						const id = yield* Effect.try(() => IdSchema.parse(projectId));
						if (
							[
								"catalog",
								"site",
							].includes(id)
						)
							return yield* Effect.fail(
								new Error("This namespace is reserved for channel metadata."),
							);
						return yield* readStorageGamePackFx({
							...source,
							prefix: `${encodeGameProjectFileStemFn(id)}/`,
						});
					}).pipe(
						Effect.mapError(
							(cause) =>
								new PackCatalogError({
									url,
									reason: "unavailable",
									message: "Could not read the game pack.",
									cause,
								}),
						),
					),
				),
			),
		readFx: (url: string) =>
			readSourceFx(url).pipe(
				Effect.flatMap((source) =>
					Effect.try({
						try: () =>
							PackCatalogSchema.parse({
								url: source.url,
								channel: source.channel,
								games: source.packs
									.map(({ pack, hash, packUrl }) => {
										const cover = readGamePackCoverFn(pack);
										const titleTranslations = readPackTitleTranslationsFn(
											pack.config,
										);
										return {
											projectId: pack.projectId,
											title: pack.config.meta.title,
											...(Object.keys(titleTranslations).length === 0
												? {}
												: {
														titleTranslations,
													}),
											version: pack.version,
											hash,
											packUrl,
											...(cover === undefined
												? {}
												: {
														coverUrl: new URL(
															`catalog/${cover.version}.avif`,
															source.url,
														).href,
													}),
										};
									})
									.sort((left, right) => {
										if (left.title !== right.title)
											return left.title < right.title ? -1 : 1;
										if (left.projectId === right.projectId) return 0;
										return left.projectId < right.projectId ? -1 : 1;
									}),
							}),
						catch: (cause) =>
							new PackCatalogError({
								url,
								reason: "unavailable",
								message: "Could not read the pack catalog.",
								cause,
							}),
					}),
				),
			),
	} satisfies StoragePackCatalog;
});
