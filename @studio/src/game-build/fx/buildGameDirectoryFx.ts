import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, writeFile } from "node:fs/promises";
import { Effect, FileSystem, Path } from "effect";
import { compileGameDirectoryFx } from "~studio/game-config-compiler/fx/compileGameDirectoryFx";
import { assertGameConfigValidFx } from "~studio/game-config-compiler/fx/assertGameConfigValidFx";
import { GameValidationError } from "~studio/game-config-diagnostic/error/GameValidationError";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { optimizeGameConfigFn } from "~studio/game-config/fn/optimizeGameConfigFn";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { normalizeGameConfigFn } from "~/game-config/fn/normalizeGameConfigFn";
import { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";
import { ResourceProcessingConcurrency } from "~studio/game-config-resource/constant/ResourceProcessingConcurrency";
import { readPortablePathCollisionFn } from "~studio/game-directory/fn/readPortablePathCollisionFn";

export namespace buildGameDirectoryFx {
	export interface Props {
		readonly input: string;
		readonly skipValidation?: boolean;
	}
}

const hashFileFx = (source: string) =>
	Effect.tryPromise({
		try: async (signal) => {
			const hash = createHash("sha256");
			for await (const chunk of createReadStream(source, {
				signal,
			}))
				hash.update(chunk);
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
	// Once the native write starts, cancellation must join it before retiring this Build.
	yield* Effect.tryPromise({
		try: () =>
			typeof source === "string" ? copyFile(source, target) : writeFile(target, source),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
});

/** Compiles private Studio sources into one configuration and flat media inventory. */
export const buildGameDirectoryFx = Effect.fn("buildGameDirectoryFx")(function* ({
	input,
	skipValidation,
}: buildGameDirectoryFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const root = yield* fileSystem.realPath(path.resolve(input));
	const compilation = yield* compileGameDirectoryFx({
		input: root,
		skipValidation,
	});
	const sourceConfig = yield* assertGameConfigValidFx(compilation);
	const config = optimizeGameConfigFn(sourceConfig);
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
	const musicUids = new Set(
		readGameResourceUsagesFn(prepareGameConfigFn(config))
			.filter((usage) => usage.resourceType === "music")
			.map((usage) => usage.resourceUid),
	);
	const resources = compilation.resources.filter(
		(resource) => resource.type !== "music" || musicUids.has(resource.uid),
	);
	const files = resources.map((resource) => ({
		uid: resource.uid,
		source:
			resource.type === "artwork" || resource.type === "image"
				? `${resource.path.slice(0, -".avif".length)}.pack.avif`
				: resource.path,
		relative: readGameResourcePathFn(resource),
	}));
	const collision = readPortablePathCollisionFn(files.map(({ relative }) => relative));
	if (collision !== undefined) {
		const firstIndex = files.findIndex(({ relative }) => relative === collision.previous);
		const first = files[firstIndex];
		const second =
			files[
				files.findIndex(
					({ relative }, index) => index > firstIndex && relative === collision.target,
				)
			];
		return yield* new GameValidationError({
			diagnostics: [
				{
					code: DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid,
					severity: DiagnosticSeverityEnumSchema.enum.Error,
					issueCode: "resource-path-collision",
					source: path.join(root, "project.json"),
					path: [
						"resources",
						project.resources.findIndex(({ uid }) => uid === second.uid),
						"uid",
					],
					message: `Built resources ${JSON.stringify(first.uid)} and ${JSON.stringify(second.uid)} have colliding output names on a portable filesystem (${JSON.stringify(first.relative)} and ${JSON.stringify(second.relative)}).`,
				},
			],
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
			config: compileGameConfigFn(compiledConfig),
			resources: inventory,
		}),
	);
	pack.config = normalizeGameConfigFn(pack.config);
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
});
