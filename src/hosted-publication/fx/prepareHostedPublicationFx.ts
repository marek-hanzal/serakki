import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile } from "node:fs/promises";
import { Effect, FileSystem, Option, Path } from "effect";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { createVisualThumbnailFx } from "~/game-config-resource/fx/createVisualThumbnailFx";
import { ResourceProcessingConcurrency } from "~/game-config-resource/constant/ResourceProcessingConcurrency";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { VersionSchema } from "~/game-version/schema/VersionSchema";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import type { Project } from "~/project-authoring/type/Project";
import { HostedPublicationSchema } from "../schema/HostedPublicationSchema";

export namespace prepareHostedPublicationFx {
	export interface Props {
		readonly sources: readonly {
			readonly input: string;
			readonly isDefault: boolean;
		}[];
		readonly gameOrigin: string;
		readonly outputDirectory: string;
	}
}

const hashResourceFx = (source: string) =>
	Effect.tryPromise({
		try: async () => {
			const hash = createHash("sha256");
			for await (const chunk of createReadStream(source)) hash.update(chunk);
			return hash.digest("hex");
		},
		catch: (cause) => cause,
	});

const resourceUrlFn = (origin: string, relative: string) =>
	new URL(relative.split("/").map(encodeURIComponent).join("/"), `${origin}/`).href;

// Text paths do not identify directories on case-insensitive volumes. Check both
// ancestor directions by inode before either recursive removal can run.
const assertDisjointOutputFx = Effect.fn("assertDisjointOutputFx")(function* (
	source: string,
	destinations: readonly string[],
) {
	const fs = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const identityFx = (directory: string) =>
		fs
			.stat(directory)
			.pipe(
				Effect.flatMap((info) =>
					Option.isSome(info.ino)
						? Effect.succeed(`${info.dev}:${info.ino.value}`)
						: Effect.fail(
								new Error("Cannot verify hosted publication directory identity."),
							),
				),
			);
	const sourceIdentity = yield* identityFx(source);
	const sourceAncestors = new Set<string>();
	let ancestor = source;
	while (true) {
		sourceAncestors.add(yield* identityFx(ancestor));
		const parent = path.dirname(ancestor);
		if (parent === ancestor) break;
		ancestor = parent;
	}
	for (const destination of destinations) {
		ancestor = destination;
		while (true) {
			if (yield* fs.exists(ancestor)) {
				const identity = yield* identityFx(ancestor);
				if (
					identity === sourceIdentity ||
					(ancestor === destination && sourceAncestors.has(identity))
				)
					return yield* Effect.fail(
						new Error(
							"Hosted publication output and pending directories must not overlap a source project.",
						),
					);
			}
			const parent = path.dirname(ancestor);
			if (parent === ancestor) break;
			ancestor = parent;
		}
	}
});

/** Builds and admits portable games locally; only metadata and immutable media URLs enter the API. */
export const prepareHostedPublicationFx = Effect.fn("prepareHostedPublicationFx")(function* ({
	sources,
	gameOrigin,
	outputDirectory,
}: prepareHostedPublicationFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const origin = yield* Effect.try(() => {
		const url = new URL(gameOrigin);
		if (
			![
				"http:",
				"https:",
			].includes(url.protocol) ||
			url.origin !== gameOrigin
		)
			throw new Error("Hosted game origin must be an HTTP origin without a path.");
		return url.origin;
	});
	if (sources.filter(({ isDefault }) => isDefault).length !== 1)
		return yield* Effect.fail(
			new Error("Hosted publication requires exactly one default game."),
		);
	const output = path.resolve(outputDirectory);
	const pending = `${output}.pending`;
	for (const { input } of sources) {
		yield* assertDisjointOutputFx(path.resolve(input), [
			output,
			pending,
		]);
	}
	yield* fileSystem.remove(pending, {
		recursive: true,
		force: true,
	});
	yield* fileSystem.makeDirectory(path.join(pending, "content"), {
		recursive: true,
	});
	const games = [];
	const projects = [];
	const staged = new Set<string>();
	for (const { input, isDefault } of sources) {
		const built = yield* buildGameDirectoryFx({
			input,
		});
		const directory = yield* readGameDirectoryFx({
			input: built.build,
		});
		const prefix = `content/${encodeGameProjectFileStemFn(directory.packageId)}/${directory.contentHash}`;
		const resources = yield* Effect.forEach(
			directory.resources,
			(resource) =>
				Effect.gen(function* () {
					const version = yield* hashResourceFx(resource.path);
					// Media identity depends on its bytes, so config edits never republish every asset.
					const relative = `content/${resource.type}/${version}${path.extname(resource.path)}`;
					if (!staged.has(relative)) {
						staged.add(relative);
						const target = path.join(pending, relative);
						yield* fileSystem.makeDirectory(path.dirname(target), {
							recursive: true,
						});
						yield* Effect.tryPromise(() => copyFile(resource.path, target));
					}
					return {
						uid: resource.uid,
						type: resource.type,
						title: resource.metadata.title,
						size: resource.size,
						version,
						url: resourceUrlFn(origin, relative),
					};
				}),
			{
				concurrency: ResourceProcessingConcurrency,
			},
		);
		const icon = directory.resources.find(
			({ uid, type }) => uid === directory.config.resources.icon && type === "artwork",
		);
		let iconUrl: string | undefined;
		if (icon !== undefined) {
			const thumbnail = yield* createVisualThumbnailFx(icon.path);
			const iconRelative = `${prefix}/icon.png`;
			yield* fileSystem.makeDirectory(path.join(pending, prefix), {
				recursive: true,
			});
			yield* fileSystem.writeFile(
				path.join(pending, iconRelative),
				Buffer.from(thumbnail.slice("data:image/png;base64,".length), "base64"),
			);
			iconUrl = resourceUrlFn(origin, iconRelative);
		}
		games.push({
			descriptor: {
				packageId: directory.packageId,
				filename: prefix,
				source: "bundled" as const,
				isDefault,
				overridesBundled: false,
				contentHash: directory.contentHash,
				title: directory.config.meta.title,
				runtime: directory.config.meta.runtime,
				...(iconUrl === undefined
					? {}
					: {
							iconUrl,
						}),
				version: directory.version,
				serakki: directory.serakki,
				projectRevision: directory.projectRevision,
			},
			config: directory.config,
			resources: resources.map(({ uid, type, url }) => ({
				uid,
				type,
				url,
			})),
		});
		const version = yield* Effect.try(() => VersionSchema.parse(directory.version));
		const project: Project = {
			projectId: directory.packageId,
			title: directory.config.meta.title,
			version: parseVersionFn(version),
			createdAtMs: 0,
			updatedAtMs: 0,
			revision: directory.projectRevision,
			config: prepareGameConfigFn(directory.config),
			resources: resources.map(({ uid, type, title, size, version }) => ({
				uid,
				type,
				title,
				size,
				version,
			})),
		};
		projects.push({
			project: serializeProjectFn(project),
			notes: [],
			resources: resources.map(({ uid, version, url }) => ({
				uid,
				version,
				url,
			})),
		});
	}
	const publication = {
		games,
		projects,
	};
	yield* Effect.try(() => HostedPublicationSchema.parse(publication));
	const serialized = JSON.stringify(publication);
	const hash = createHash("sha256").update(serialized).digest("hex");
	yield* fileSystem.writeFileString(path.join(pending, "publication.json"), serialized);
	yield* fileSystem.makeDirectory(path.join(pending, "content", "publication-receipts"), {
		recursive: true,
	});
	yield* fileSystem.writeFileString(
		path.join(pending, "content", "publication-receipts", `${hash}.json`),
		JSON.stringify({
			hash,
		}),
	);
	yield* fileSystem.remove(output, {
		recursive: true,
		force: true,
	});
	yield* fileSystem.rename(pending, output);
	return {
		games: games.length,
		projects: projects.length,
		output,
	};
});
