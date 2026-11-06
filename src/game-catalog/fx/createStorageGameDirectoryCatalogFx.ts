import type { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";
import { Effect } from "effect";
import { z } from "zod";
import type { StoragePackCatalog } from "~/pack-catalog/service/StoragePackCatalog";
import type { GameDirectoryFileSchema } from "../schema/GameDirectoryFileSchema";
import type { GameBackend } from "../service/GameBackend";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { readHostedResourceUrlFn } from "~/hosted-publication/fn/readHostedResourceUrlFn";
import { issueBunnyDirectoryAccessFx } from "~/resource-delivery/fx/issueBunnyDirectoryAccessFx";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { readPackTitleTranslationsFn } from "~/pack-translation/fn/readPackTitleTranslationsFn";

const miniGameSchema = z.strictObject({
	source: z.url(),
	projectId: IdSchema,
});

export namespace createStorageGameDirectoryCatalogFx {
	export interface Props {
		readonly storage: StoragePackCatalog;
		readonly communitySource?: string;
		readonly readEntitlementsFx: Effect.Effect<readonly EntitlementSchema.Type[], unknown>;
		readonly miniGame: {
			readonly source: string;
			readonly projectId: string;
		};
		readonly premium?: {
			readonly origin: string;
			readonly key: string | undefined;
		};
	}
}

const describeGameFn = (
	entry: StoragePackCatalog.Pack,
	access?: BunnyDirectoryAccessSchema.Type,
) => {
	const { pack, hash, packUrl } = entry;
	const titleTranslations = readPackTitleTranslationsFn(pack.config);
	const icon = pack.resources.find(
		({ uid, type }) => uid === pack.config.resources.icon && type === "artwork",
	);
	const descriptor = {
		packageId: pack.projectId,
		filename: packUrl,
		source: "bundled",
		overridesBundled: false,
		contentHash: hash,
		title: pack.config.meta.title,
		...(Object.keys(titleTranslations).length === 0
			? {}
			: {
					titleTranslations,
				}),
		...(icon === undefined
			? {}
			: {
					iconUrl: readHostedResourceUrlFn(packUrl, icon),
				}),
		resourceAccess: access,
		version: pack.version,
		serakki: pack.serakki,
		projectRevision: pack.projectRevision,
	} satisfies GameDirectoryFileSchema.Type;
	return {
		descriptor,
		config: pack.config,
		resources: pack.resources.map((resource) => ({
			uid: resource.uid,
			type: resource.type,
			url: readHostedResourceUrlFn(packUrl, resource),
		})),
	};
};

/** Game consumes current trusted S3 packs; no build snapshot or SQL projection exists. */
export const createStorageGameDirectoryCatalogFx = Effect.fn("createStorageGameDirectoryCatalogFx")(
	function* ({
		storage,
		premium,
		miniGame,
		communitySource,
		readEntitlementsFx,
	}: createStorageGameDirectoryCatalogFx.Props) {
		const mini = yield* Effect.try(() => {
			const value = miniGameSchema.parse(miniGame);
			const source = new URL(value.source).href;
			if (!storage.sources.includes(source))
				throw new Error("Mini requires a configured storage source.");
			return {
				...value,
				source,
			};
		});
		const readFeaturesFx = readEntitlementsFx.pipe(
			Effect.mapError(
				() =>
					new EntitlementError({
						reason: "unavailable",
					}),
			),
			Effect.map((grants) => new Set(grants.map(({ feature }) => feature))),
		);
		const premiumSource = yield* Effect.try(() => {
			if (premium === undefined) return undefined;
			const url = new URL(premium.origin);
			if (!storage.sources.includes(url.href))
				throw new Error("Premium CDN requires a configured storage source.");
			return {
				url: url.href,
				origin: url.origin,
				key: premium.key,
			};
		});
		const signResourceAccessFx = (filename: string, features: ReadonlySet<string>) =>
			Effect.gen(function* () {
				if (premiumSource?.key === undefined || premiumSource.key === "")
					return yield* Effect.fail(new Error("Premium CDN signing is unavailable."));
				const directory = yield* Effect.try({
					try: () => {
						const url = new URL(filename);
						const parts = url.pathname.slice(1).split("/");
						const projectId = IdSchema.parse(decodeURIComponent(parts[0] ?? ""));
						const expected = new URL(
							`${encodeURIComponent(projectId)}/pack.json`,
							premiumSource.url,
						);
						if (
							// biome-ignore lint/plugin/review-long-condition: Premium pack admission requires the exact canonical pack filename under its package directory, including its original URL spelling.
							filename !== url.href ||
							parts.length !== 2 ||
							parts[1] !== "pack.json" ||
							url.href !== expected.href ||
							new URL(".", url).pathname === "/"
						)
							throw new Error("Invalid Premium game directory.");
						if (
							!features.has("serakki") ||
							![
								...features,
							].some(
								(feature) =>
									feature.startsWith("serapack-") &&
									feature !== "serapack-mini" &&
									encodeGameProjectFileStemFn(
										feature.slice("serapack-".length),
									) === projectId,
							)
						)
							throw new EntitlementError({
								reason: "forbidden",
							});
						return new URL(".", url);
					},
					catch: (error) =>
						error instanceof EntitlementError
							? error
							: new Error("Invalid Premium game directory."),
				});
				return yield* issueBunnyDirectoryAccessFx({
					origin: premiumSource.origin,
					key: premiumSource.key,
					prefix: directory.pathname,
				});
			});
		const describeGameFx = (
			entry: StoragePackCatalog.Pack,
			source: string,
			features: ReadonlySet<string>,
		) =>
			Effect.gen(function* () {
				const access =
					premiumSource !== undefined && source === premiumSource.url
						? yield* signResourceAccessFx(entry.packUrl, features)
						: undefined;
				return describeGameFn(entry, access);
			});
		const readCurrentFx = Effect.gen(function* () {
			const features = yield* readFeaturesFx;
			if (!features.has("mini") && !features.has("serakki"))
				return yield* Effect.fail(
					new EntitlementError({
						reason: "forbidden",
					}),
				);
			// Mini owns one exact trusted pack; its claim never authorizes other public/community content.
			const content = [
				...features,
			]
				.filter((feature) => feature.startsWith("serapack-") && feature !== "serapack-mini")
				.map((feature) => feature.slice("serapack-".length));
			const sources = features.has("serakki")
				? yield* Effect.forEach(
						storage.sources.filter(
							(source) => source === communitySource || content.length > 0,
						),
						(source) =>
							storage.readSourceFx(source, {
								include: source === communitySource ? undefined : content,
								exclude: [
									mini.projectId,
								],
							}),
						{
							concurrency: 3,
						},
					)
				: [];
			if (features.has("mini") && features.has("serapack-mini")) {
				const entry = yield* storage.readProjectFx(mini.source, mini.projectId);
				if (entry !== undefined)
					sources.push({
						url: mini.source,
						channel: "public",
						packs: [
							entry,
						],
					});
			}

			const ids = new Set<string>();
			const games = [];
			for (const source of sources) {
				for (const entry of source.packs) {
					if (ids.has(entry.pack.projectId))
						return yield* Effect.fail(
							new Error(
								"Cloud Game identities must be unique across configured sources.",
							),
						);
					ids.add(entry.pack.projectId);
					const game = yield* describeGameFx(entry, source.url, features);
					games.push(game);
				}
			}
			return games;
		});
		return {
			renewResourceAccessFx: (filename: string) =>
				Effect.gen(function* () {
					const features = yield* readFeaturesFx;
					if (!features.has("serakki"))
						return yield* Effect.fail(
							new EntitlementError({
								reason: "forbidden",
							}),
						);
					return yield* signResourceAccessFx(filename, features);
				}),
			listFx: readCurrentFx.pipe(
				Effect.map((games) => games.map(({ descriptor }) => descriptor)),
			),
			readFx: (packageId: string) =>
				Effect.gen(function* () {
					const id = yield* Effect.try(() => IdSchema.parse(packageId));
					const features = yield* readFeaturesFx;
					const isMini = id === mini.projectId;
					const hasContent = features.has(isMini ? "serapack-mini" : `serapack-${id}`);
					if (
						!features.has(isMini ? "mini" : "serakki") ||
						((isMini || id === "serakki") && !hasContent)
					)
						return yield* Effect.fail(
							new EntitlementError({
								reason: "forbidden",
							}),
						);
					const allowedSources = isMini
						? [
								mini.source,
							]
						: storage.sources.filter(
								(source) => hasContent || source === communitySource,
							);
					if (allowedSources.length === 0)
						return yield* Effect.fail(
							new EntitlementError({
								reason: "forbidden",
							}),
						);

					const candidates = yield* Effect.forEach(
						allowedSources,
						(source) =>
							storage
								.readProjectFx(source, id)
								.pipe(
									Effect.flatMap((entry) =>
										entry === undefined
											? Effect.succeed(undefined)
											: describeGameFx(entry, source, features),
									),
								),
						{
							concurrency: 3,
						},
					);
					const games = candidates.filter((game) => game !== undefined);
					if (games.length > 1)
						return yield* Effect.fail(
							new Error(
								"Cloud Game identities must be unique across configured sources.",
							),
						);
					return games.map(({ descriptor, config, resources }) => ({
						...descriptor,
						config,
						resources,
					}));
				}),
			importFx: () =>
				Effect.fail(new Error("Native game directories are unavailable in the cloud.")),
			removeFx: () => Effect.fail(new Error("Published bundled games cannot be removed.")),
			releaseResourcesFx: () => Effect.void,
		} satisfies GameBackend;
	},
);
