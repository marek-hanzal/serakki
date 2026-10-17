import type { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";
import { Effect } from "effect";
import { z } from "zod";
import type { StoragePackCatalog } from "~/pack-catalog/service/StoragePackCatalog";
import type { GameDirectoryFileSchema } from "../schema/GameDirectoryFileSchema";
import type { GameBackend } from "../service/GameBackend";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { readHostedResourceUrlFn } from "~/hosted-publication/fn/readHostedResourceUrlFn";
import { issueBunnyDirectoryAccessFx } from "~/resource-delivery/fx/issueBunnyDirectoryAccessFx";

const defaultGameSchema = z.strictObject({
	source: z.url(),
	projectId: IdSchema,
});

export namespace createStorageGameDirectoryCatalogFx {
	export interface Props {
		readonly storage: StoragePackCatalog;
		readonly defaultGame?: unknown;
		readonly premium?: {
			readonly origin: string;
			readonly key: string | undefined;
		};
	}
}

const describeGameFn = (
	entry: StoragePackCatalog.Pack,
	source: string,
	selected: z.infer<typeof defaultGameSchema> | undefined,
	access?: BunnyDirectoryAccessSchema.Type,
) => {
	const { pack, hash, packUrl } = entry;
	const icon = pack.resources.find(
		({ uid, type }) => uid === pack.config.resources.icon && type === "artwork",
	);
	const descriptor = {
		packageId: pack.projectId,
		filename: packUrl,
		source: "bundled",
		isDefault: selected?.source === source && selected.projectId === pack.projectId,
		overridesBundled: false,
		contentHash: hash,
		title: pack.config.meta.title,
		runtime: pack.config.meta.runtime,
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
	function* ({ storage, defaultGame, premium }: createStorageGameDirectoryCatalogFx.Props) {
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
		const selected = yield* Effect.try(() => {
			if (defaultGame === undefined) return undefined;
			const value = defaultGameSchema.parse(defaultGame);
			const source = new URL(value.source).href;
			if (!storage.sources.includes(source))
				throw new Error("The default Game requires a configured storage source.");
			return {
				source,
				projectId: value.projectId,
			};
		});
		const renewResourceAccessFx = (filename: string) =>
			Effect.gen(function* () {
				if (premiumSource?.key === undefined || premiumSource.key === "")
					return yield* Effect.fail(new Error("Premium CDN signing is unavailable."));
				const directory = yield* Effect.try(() => {
					const url = new URL(filename);
					const parts = url.pathname.slice(1).split("/");
					const projectId = IdSchema.parse(decodeURIComponent(parts[0] ?? ""));
					const expected = new URL(
						`${encodeURIComponent(projectId)}/pack.json`,
						premiumSource.url,
					);
					if (
						filename !== url.href ||
						parts.length !== 2 ||
						parts[1] !== "pack.json" ||
						url.href !== expected.href ||
						new URL(".", url).pathname === "/"
					)
						throw new Error("Invalid Premium game directory.");
					return new URL(".", url);
				});
				return yield* issueBunnyDirectoryAccessFx({
					origin: premiumSource.origin,
					key: premiumSource.key,
					prefix: directory.pathname,
				});
			});
		const describeGameFx = (entry: StoragePackCatalog.Pack, source: string) =>
			Effect.gen(function* () {
				const access =
					premiumSource !== undefined && source === premiumSource.url
						? yield* renewResourceAccessFx(entry.packUrl)
						: undefined;
				return describeGameFn(entry, source, selected, access);
			});
		const readCurrentFx = Effect.gen(function* () {
			const sources = yield* Effect.forEach(storage.sources, storage.readSourceFx, {
				concurrency: 3,
			});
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
					games.push(yield* describeGameFx(entry, source.url));
				}
			}
			return games;
		});
		return {
			renewResourceAccessFx,
			listFx: readCurrentFx.pipe(
				Effect.map((games) => games.map(({ descriptor }) => descriptor)),
			),
			readFx: (packageId: string) =>
				Effect.gen(function* () {
					const id = yield* Effect.try(() => IdSchema.parse(packageId));
					const candidates = yield* Effect.forEach(
						storage.sources,
						(source) =>
							storage
								.readProjectFx(source, id)
								.pipe(
									Effect.flatMap((entry) =>
										entry === undefined
											? Effect.succeed(undefined)
											: describeGameFx(entry, source),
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
