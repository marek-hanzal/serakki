import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { readHostedResourceUrlFn } from "../fn/readHostedResourceUrlFn";
import { createHash } from "node:crypto";
import { Effect, FileSystem, Option, Path } from "effect";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { PackChannelSchema } from "~/pack-catalog/schema/PackChannelSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { readGamePackCoverFn } from "~/game-pack/fn/readGamePackCoverFn";
import { HostedPublicationSchema } from "../schema/HostedPublicationSchema";
import { writeHostedPackFx } from "./writeHostedPackFx";

export namespace prepareHostedPublicationFx {
	export interface Props {
		readonly sources: readonly {
			readonly input: string;
			readonly isDefault: boolean;
			readonly channel: PackChannelSchema.Type["channel"];
		}[];
		readonly origins: {
			readonly public: string;
			readonly premium: string;
			readonly community: string;
		};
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
	origins,
	outputDirectory,
}: prepareHostedPublicationFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	for (const origin of Object.values(origins))
		yield* Effect.try(() => {
			const url = new URL(origin);
			if (
				![
					"http:",
					"https:",
				].includes(url.protocol) ||
				url.origin !== origin
			)
				throw new Error("Hosted pack channels require HTTP origins without paths.");
		});
	if (new Set(Object.values(origins)).size !== 3)
		return yield* Effect.fail(new Error("Pack channels require separate origins."));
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
	yield* fileSystem.makeDirectory(path.join(pending, "public"), {
		recursive: true,
	});
	const games = [];
	for (const { input, isDefault, channel } of sources) {
		const built = yield* buildGameDirectoryFx({
			input,
		});
		const directory = yield* readGameDirectoryFx({
			input: built.build,
		});
		const { pack, hash, url } = yield* writeHostedPackFx({
			directory,
			baseUrl: origins[channel],
			outputDirectory: path.join(pending, channel),
		});
		const resources = pack.resources;
		const stem = encodeGameProjectFileStemFn(pack.projectId);
		if (stem === "catalog")
			return yield* Effect.fail(
				new Error("The catalog namespace is reserved for public discovery."),
			);
		// This full manifest is the folder's current pack, not an entry in a second game index.
		// Immutable releases remain snapshots for already acquired clients.
		yield* fileSystem.copyFile(
			path.join(pending, channel, stem, "releases", hash, "pack.json"),
			path.join(pending, channel, stem, "pack.json"),
		);
		const cover = readGamePackCoverFn(pack);
		if (cover !== undefined) {
			yield* fileSystem.makeDirectory(path.join(pending, channel, "catalog"), {
				recursive: true,
			});
			yield* fileSystem.copyFile(
				path.join(pending, channel, stem, "releases", hash, readGameResourcePathFn(cover)),
				path.join(pending, channel, "catalog", `${cover.version}.avif`),
			);
		}
		const icon = resources.find(
			({ uid, type }) => uid === pack.config.resources.icon && type === "artwork",
		);
		const iconUrl = icon === undefined ? undefined : readHostedResourceUrlFn(url, icon);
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
	}
	const publication = {
		games,
	};
	for (const channel of [
		"premium",
		"public",
		"community",
	] as const) {
		const metadata = yield* Effect.try(() =>
			PackChannelSchema.parse({
				serakki: SerakkiAppVersion,
				channel,
			}),
		);
		yield* fileSystem.makeDirectory(path.join(pending, channel), {
			recursive: true,
		});
		yield* fileSystem.writeFileString(
			path.join(pending, channel, "catalog.json"),
			JSON.stringify(metadata),
		);
	}
	yield* Effect.try(() => HostedPublicationSchema.parse(publication));
	const serialized = JSON.stringify(publication);
	const hash = createHash("sha256").update(serialized).digest("hex");
	yield* fileSystem.writeFileString(path.join(pending, "publication.json"), serialized);
	yield* fileSystem.makeDirectory(path.join(pending, "public", "publication-receipts"), {
		recursive: true,
	});
	yield* fileSystem.writeFileString(
		path.join(pending, "public", "publication-receipts", `${hash}.json`),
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
		output,
	};
});
