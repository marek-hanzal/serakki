import { withNodeImageProcessingFx } from "~/image-processing/fx/withNodeImageProcessingFx";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, writeFile } from "node:fs/promises";
import { Effect, FileSystem, Path } from "effect";
import { compileGameDirectoryFx } from "~/game-config-compiler/fx/compileGameDirectoryFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { createArtworkCacheFn } from "~/game-config-resource/fn/createArtworkCacheFn";
import { prepareGameArtworkFx } from "~/game-config-resource/fx/prepareGameArtworkFx";
import { ArtworkLimits } from "~/game-config-resource/constant/ArtworkLimits";
import { ResourceProcessingConcurrency } from "~/game-config-resource/constant/ResourceProcessingConcurrency";

export namespace buildGameDirectoryFx {
	export interface Props {
		readonly input: string;
		readonly skipValidation?: boolean;
		readonly visualCache?: prepareGameArtworkFx.Cache;
	}
}

const hashFileFx = (source: string) =>
	Effect.tryPromise({
		try: async () => {
			const hash = createHash("sha256");
			for await (const chunk of createReadStream(source)) hash.update(chunk);
			return hash.digest("hex");
		},
		catch: (cause) => cause,
	});

const writeBuildFileFx = Effect.fn("buildGameDirectoryFx.writeBuildFileFx")(function* (
	source: string | Buffer,
	target: string,
) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const sourceHash =
		typeof source === "string"
			? yield* hashFileFx(source)
			: createHash("sha256").update(source).digest("hex");
	const targetHash = yield* hashFileFx(target).pipe(
		Effect.catch(() => Effect.succeed(undefined)),
	);
	if (sourceHash === targetHash) return;
	yield* fileSystem.makeDirectory(path.dirname(target), {
		recursive: true,
	});
	yield* Effect.tryPromise({
		try: () =>
			typeof source === "string" ? copyFile(source, target) : writeFile(target, source),
		catch: (cause) => cause,
	});
});

/** Compiles private Editor sources into one configuration and flat media inventory. */
export const buildGameDirectoryFx = Effect.fn("buildGameDirectoryFx")(function* ({
	input,
	skipValidation,
	visualCache,
}: buildGameDirectoryFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const root = yield* fileSystem.realPath(path.resolve(input));
	const compilation = yield* compileGameDirectoryFx({
		input: root,
		skipValidation,
	});
	const config = yield* assertGameConfigValidFx(compilation);
	const identity = compilation.projectIdentity;
	if (identity === undefined)
		return yield* Effect.fail(new Error("The project has no identity."));
	const project = compilation.project;
	if (project === undefined)
		return yield* Effect.fail(new Error("The project snapshot is unavailable."));
	const metadataById = new Map(
		project.resources.map((resource) => [
			resource.uid,
			resource,
		]),
	);
	const build = path.join(root, "build");
	const cache = visualCache ?? createArtworkCacheFn(root);
	const musicUids = new Set(
		readGameResourceUsagesFn(prepareGameConfigFn(config))
			.filter((usage) => usage.resourceType === "music")
			.map((usage) => usage.resourceUid),
	);
	const resources = compilation.resources.filter(
		(resource) => resource.type !== "music" || musicUids.has(resource.uid),
	);
	const artworkSources = new Map<string, string>();
	const artworkKeys = new Map<string, string>();
	for (const resource of resources) {
		if (resource.type !== "artwork") continue;
		const key = yield* hashFileFx(resource.path);
		artworkKeys.set(resource.path, key);
		artworkSources.set(key, resource.path);
	}
	// Prepare each source content once, even when multiple UIDs share it on a cold build.
	const artwork = new Map(
		yield* Effect.forEach(
			[
				...artworkSources,
			],
			([key, source]) =>
				prepareGameArtworkFx({
					source,
					width: ArtworkLimits.packedMaxDimension,
					cache,
				}).pipe(
					Effect.map(
						(prepared) =>
							[
								key,
								prepared,
							] as const,
					),
					Effect.uninterruptible,
				),
			{
				concurrency: ResourceProcessingConcurrency,
			},
		),
	);
	const preparedArtwork = [
		...artwork.values(),
	];
	yield* Effect.log(
		`Artwork resize cache: ${preparedArtwork.filter(({ cacheHit }) => cacheHit).length} hits, ${preparedArtwork.filter(({ cacheHit, resized }) => !cacheHit && resized).length} conversions.`,
	);
	const files: Array<{
		readonly source: string | Buffer;
		readonly relative: string;
	}> = [];
	for (const resource of resources) {
		const key = artworkKeys.get(resource.path);
		const prepared = key === undefined ? undefined : artwork.get(key);
		files.push({
			source: prepared?.source ?? resource.path,
			relative: readGameResourcePathFn(resource),
		});
	}
	yield* fileSystem.makeDirectory(build, {
		recursive: true,
	});
	yield* Effect.forEach(
		files,
		({ source, relative }) =>
			writeBuildFileFx(source, path.join(build, relative)).pipe(Effect.uninterruptible),
		{
			concurrency: ResourceProcessingConcurrency,
		},
	);
	const inventory = yield* Effect.forEach(
		resources,
		(resource) =>
			Effect.gen(function* () {
				const target = path.join(build, readGameResourcePathFn(resource));
				const metadata = metadataById.get(resource.uid);
				if (metadata === undefined)
					return yield* Effect.fail(
						new Error(`Resource ${resource.uid} has no project metadata.`),
					);
				return {
					uid: resource.uid,
					type: resource.type,
					title: metadata.title,
					size: Number((yield* fileSystem.stat(target)).size),
					version: yield* hashFileFx(target),
				};
			}),
		{
			concurrency: ResourceProcessingConcurrency,
		},
	);
	const { $schema: _schema, ...compiledConfig } = config;
	const pack = yield* Effect.try(() =>
		GamePackSchema.parse({
			projectId: config.meta.id,
			version: identity.version,
			serakki: project.serakki,
			projectRevision: project.revision,
			config: compiledConfig,
			resources: inventory,
		}),
	);
	const serialized = Buffer.from(JSON.stringify(pack));
	yield* writeBuildFileFx(serialized, path.join(build, "pack.json"));
	const desired = new Set([
		"pack.json",
		...files.map(({ relative }) => relative),
	]);
	const entries = (yield* fileSystem.readDirectory(build, {
		recursive: true,
	})).sort((left, right) => right.length - left.length);
	for (const relative of entries) {
		if (desired.has(relative)) continue;
		const target = path.join(build, relative);
		const info = yield* fileSystem.stat(target);
		if (
			info.type === "File" ||
			(info.type === "Directory" && (yield* fileSystem.readDirectory(target)).length === 0)
		)
			yield* fileSystem.remove(target, {
				recursive: info.type === "Directory",
			});
	}
	const bytes =
		serialized.byteLength + inventory.reduce((total, resource) => total + resource.size, 0);
	return {
		input: root,
		build,
		packageId: config.meta.id,
		projectRevision: project.revision,
		version: identity.version,
		json: compilation.json,
		resources: resources.length,
		bytes,
		contentHash: createHash("sha256").update(serialized).digest("hex"),
		diagnostics: compilation.diagnostics,
	} as const;
}, withNodeImageProcessingFx);
