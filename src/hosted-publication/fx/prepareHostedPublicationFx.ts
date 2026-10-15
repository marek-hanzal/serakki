import { createHash } from "node:crypto";
import { Effect, FileSystem, Option, Path } from "effect";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { VersionSchema } from "~/game-version/schema/VersionSchema";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import type { Project } from "~/project-authoring/type/Project";
import { HostedPublicationSchema } from "../schema/HostedPublicationSchema";
import { writeHostedPackFx } from "./writeHostedPackFx";

export namespace prepareHostedPublicationFx {
	export interface Props {
		readonly sources: readonly {
			readonly input: string;
			readonly isDefault: boolean;
		}[];
		readonly packOrigin: string;
		readonly outputDirectory: string;
	}
}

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
	packOrigin,
	outputDirectory,
}: prepareHostedPublicationFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const origin = yield* Effect.try(() => {
		const url = new URL(packOrigin);
		if (
			![
				"http:",
				"https:",
			].includes(url.protocol) ||
			url.origin !== packOrigin
		)
			throw new Error("Hosted pack origin must be an HTTP origin without a path.");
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
	yield* fileSystem.makeDirectory(path.join(pending, "pack"), {
		recursive: true,
	});
	const games = [];
	const projects = [];
	for (const { input, isDefault } of sources) {
		const built = yield* buildGameDirectoryFx({
			input,
		});
		const directory = yield* readGameDirectoryFx({
			input: built.build,
		});
		const { pack, hash, url } = yield* writeHostedPackFx({
			directory,
			baseUrl: origin,
			outputDirectory: path.join(pending, "pack"),
		});
		const resources = pack.resources;
		const iconUrl = resources.find(
			({ uid, type }) => uid === pack.config.resources.icon && type === "artwork",
		)?.url;
		games.push({
			descriptor: {
				packageId: pack.projectId,
				filename: url,
				source: "bundled" as const,
				isDefault,
				overridesBundled: false,
				contentHash: hash,
				title: pack.config.meta.title,
				runtime: pack.config.meta.runtime,
				...(iconUrl === undefined
					? {}
					: {
							iconUrl,
						}),
				version: pack.version,
				serakki: pack.serakki,
				projectRevision: pack.projectRevision,
			},
			packUrl: url,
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
	yield* fileSystem.makeDirectory(path.join(pending, "pack", "public", "publication-receipts"), {
		recursive: true,
	});
	yield* fileSystem.writeFileString(
		path.join(pending, "pack", "public", "publication-receipts", `${hash}.json`),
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
