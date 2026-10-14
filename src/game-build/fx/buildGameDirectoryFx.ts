import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, writeFile } from "node:fs/promises";
import { Effect, FileSystem, Path } from "effect";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { hashGameDirectoryFx } from "~/game-directory/fx/hashGameDirectoryFx";
import { collectSourceFilesFx } from "~/game-config-source/fx/collectSourceFilesFx";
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

/** Produces the same portable source layout, preserving originals and unchanged output files. */
export const buildGameDirectoryFx = Effect.fn("buildGameDirectoryFx")(function* ({
	input,
	skipValidation,
	visualCache,
}: buildGameDirectoryFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const directory = yield* readGameDirectoryFx({
		input,
		skipValidation,
	});
	const root = directory.root;
	const build = path.join(root, "build");
	const cache = visualCache ?? createArtworkCacheFn(root);
	const sourceFiles = yield* collectSourceFilesFx({
		input: root,
	});
	const musicUids = new Set(
		readGameResourceUsagesFn(prepareGameConfigFn(directory.config))
			.filter((usage) => usage.resourceType === "music")
			.map((usage) => usage.resourceUid),
	);
	const resources = directory.resources.filter(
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
	}> = [
		...[
			path.join(root, "project.json"),
			path.join(root, "schema.json"),
			...sourceFiles.json,
		].map((source) => ({
			source,
			relative: path.relative(root, source),
		})),
	];
	for (const resource of resources) {
		const key = artworkKeys.get(resource.path);
		const prepared = key === undefined ? undefined : artwork.get(key);
		files.push({
			source: prepared?.source ?? resource.path,
			relative: path.relative(root, resource.path),
		});
		const sidecar = path.join(path.dirname(resource.path), `${resource.uid}.json`);
		files.push({
			source: sidecar,
			relative: path.relative(root, sidecar),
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
	const desired = new Set(files.map(({ relative }) => path.normalize(relative)));
	for (const relative of yield* fileSystem.readDirectory(build, {
		recursive: true,
	})) {
		if (desired.has(path.normalize(relative))) continue;
		const target = path.join(build, relative);
		if ((yield* fileSystem.stat(target)).type === "File") yield* fileSystem.remove(target);
	}
	let bytes = 0;
	for (const { relative } of files)
		bytes += Number((yield* fileSystem.stat(path.join(build, relative))).size);
	return {
		input: root,
		build,
		packageId: directory.packageId,
		projectRevision: directory.projectRevision,
		version: directory.version,
		json: directory.json,
		resources: resources.length,
		bytes,
		contentHash: yield* hashGameDirectoryFx(build),
		diagnostics: directory.diagnostics,
	} as const;
});
