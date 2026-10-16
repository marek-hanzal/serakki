import { Effect } from "effect";
import { z } from "zod";
import type { StoragePackCatalog } from "~/pack-catalog/service/StoragePackCatalog";
import type { GameDirectoryFileSchema } from "../schema/GameDirectoryFileSchema";
import type { GameBackend } from "../service/GameBackend";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { readHostedResourceUrlFn } from "~/hosted-publication/fn/readHostedResourceUrlFn";

const defaultGameSchema = z.strictObject({
	source: z.url(),
	projectId: IdSchema,
});

export namespace createStorageGameDirectoryCatalogFx {
	export interface Props {
		readonly storage: StoragePackCatalog;
		readonly defaultGame?: unknown;
	}
}

const describeGameFn = (
	entry: StoragePackCatalog.Pack,
	source: string,
	selected: z.infer<typeof defaultGameSchema> | undefined,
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

/** Game consumes current admitted S3 packs; no build snapshot or SQL projection exists. */
export const createStorageGameDirectoryCatalogFx = Effect.fn("createStorageGameDirectoryCatalogFx")(
	function* ({ storage, defaultGame }: createStorageGameDirectoryCatalogFx.Props) {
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
					games.push(describeGameFn(entry, source.url, selected));
				}
			}
			return games;
		});
		return {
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
									Effect.map((entry) =>
										entry === undefined
											? undefined
											: describeGameFn(entry, source, selected),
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
