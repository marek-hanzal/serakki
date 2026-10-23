import { Effect, FileSystem, Option, Path } from "effect";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { PackChannelSchema } from "~/pack-catalog/schema/PackChannelSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { readGamePackCoverFn } from "~/game-pack/fn/readGamePackCoverFn";
import { writeHostedPackFx } from "./writeHostedPackFx";

export namespace prepareHostedPublicationFx {
	export interface Props {
		readonly sources: readonly {
			readonly input: string;
			readonly channel: PackChannelSchema.Type["channel"];
		}[];
		readonly prepared?: Readonly<Record<string, string>>;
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
							"Hosted publication output and pending directories must not overlap a source project or prepared game.",
						),
					);
			}
			const parent = path.dirname(ancestor);
			if (parent === ancestor) break;
			ancestor = parent;
		}
	}
});

/** Prepares exact portable games and channel files from current builds or explicit prepared inputs. */
export const prepareHostedPublicationFx = Effect.fn("prepareHostedPublicationFx")(function* ({
	sources,
	prepared,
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
	const output = path.resolve(outputDirectory);
	const pending = `${output}.pending`;
	for (const { input } of sources) {
		yield* assertDisjointOutputFx(path.resolve(input), [
			output,
			pending,
		]);
		const compiled = prepared?.[path.resolve(input)];
		if (compiled !== undefined)
			yield* assertDisjointOutputFx(path.resolve(compiled), [
				output,
				pending,
			]);
	}
	// Join each accepted reset mutation, observing cancellation before preparing any games.
	yield* fileSystem
		.remove(pending, {
			recursive: true,
			force: true,
		})
		.pipe(Effect.uninterruptible);
	yield* fileSystem
		.makeDirectory(path.join(pending, "public"), {
			recursive: true,
		})
		.pipe(Effect.uninterruptible);
	const projectIds = new Set<string>();
	for (const { input, channel } of sources) {
		const compiled =
			prepared?.[path.resolve(input)] ??
			(yield* buildGameDirectoryFx({
				input,
			})).build;
		const directory = yield* readGameDirectoryFx({
			input: compiled,
		});
		const { pack } = yield* writeHostedPackFx({
			directory,
			baseUrl: origins[channel],
			outputDirectory: path.join(pending, channel),
		});
		const stem = encodeGameProjectFileStemFn(pack.projectId);
		if (
			[
				"catalog",
				"site",
			].includes(stem)
		)
			return yield* Effect.fail(
				new Error("This namespace is reserved for channel metadata."),
			);
		const cover = readGamePackCoverFn(pack);
		if (cover !== undefined) {
			// Join each mutation before cancellation can release this tree to another reset.
			yield* fileSystem
				.makeDirectory(path.join(pending, channel, "catalog"), {
					recursive: true,
				})
				.pipe(Effect.uninterruptible);
			yield* fileSystem
				.copyFile(
					path.join(pending, channel, stem, "assets", `${cover.version}.avif`),
					path.join(pending, channel, "catalog", `${cover.version}.avif`),
				)
				.pipe(Effect.uninterruptible);
		}
		if (projectIds.has(pack.projectId))
			return yield* Effect.fail(new Error("Published game identities must be unique."));
		projectIds.add(pack.projectId);
	}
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
		yield* fileSystem
			.makeDirectory(path.join(pending, channel), {
				recursive: true,
			})
			.pipe(Effect.uninterruptible);
		yield* fileSystem
			.writeFileString(path.join(pending, channel, "catalog.json"), JSON.stringify(metadata))
			.pipe(Effect.uninterruptible);
	}
	// Once replacement removes the old output, finish installing the admitted candidate.
	yield* fileSystem
		.remove(output, {
			recursive: true,
			force: true,
		})
		.pipe(Effect.andThen(fileSystem.rename(pending, output)), Effect.uninterruptible);
	return {
		games: projectIds.size,
		output,
	};
});
