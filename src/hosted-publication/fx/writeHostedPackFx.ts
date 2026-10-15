import { Effect, FileSystem, Path } from "effect";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { GameDirectory } from "~/game-directory/type/GameDirectory";
import { copyGameDirectoryFx } from "~/game-directory/fx/copyGameDirectoryFx";
import { hashGameDirectoryFx } from "~/game-directory/fx/hashGameDirectoryFx";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";

export namespace writeHostedPackFx {
	export interface Props {
		readonly directory: GameDirectory;
		/** Delivery base only; no location is written into the compiled pack. */
		readonly baseUrl: string;
		readonly outputDirectory: string;
	}
	export interface Output {
		readonly pack: GamePackSchema.Type;
		readonly hash: string;
		readonly url: string;
	}
}

/** Publishes exact Build bytes; hosted delivery never compiles config or transforms media. */
export const writeHostedPackFx = Effect.fn("writeHostedPackFx")(function* ({
	directory,
	baseUrl,
	outputDirectory,
}: writeHostedPackFx.Props) {
	const fs = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const base = yield* Effect.try(() => {
		const url = new URL(baseUrl);
		if (
			![
				"http:",
				"https:",
			].includes(url.protocol) ||
			url.search ||
			url.hash ||
			url.username ||
			url.password
		)
			throw new Error(
				"Pack base must be an HTTP URL without credentials, query or fragment.",
			);
		return `${url.href.replace(/\/+$/, "")}/`;
	});
	const hash = directory.contentHash;
	const relative = `${encodeGameProjectFileStemFn(directory.packageId)}/releases/${hash}/pack.json`;
	const release = path.dirname(path.join(outputDirectory, relative));
	yield* fs.makeDirectory(outputDirectory, {
		recursive: true,
	});
	return yield* Effect.acquireUseRelease(
		fs.makeTempDirectory({
			directory: outputDirectory,
			prefix: ".pending-pack-",
		}),
		(temporary) =>
			Effect.gen(function* () {
				const copied = yield* copyGameDirectoryFx({
					input: directory.root,
					output: temporary,
				});
				if (copied.contentHash !== hash)
					return yield* Effect.fail(new Error("The Build changed before publication."));
				if (yield* fs.exists(release)) {
					if ((yield* hashGameDirectoryFx(release)) !== hash)
						return yield* Effect.fail(
							new Error("The existing release differs from its pack."),
						);
				} else {
					yield* fs.makeDirectory(path.dirname(release), {
						recursive: true,
					});
					yield* fs.rename(temporary, release);
				}
				const source = yield* fs.readFileString(path.join(release, "pack.json"));
				const pack = yield* Effect.try(() => GamePackSchema.parse(JSON.parse(source)));
				const url = yield* Effect.try(
					() => new URL(relative.split("/").map(encodeURIComponent).join("/"), base).href,
				);
				return {
					pack,
					hash,
					url,
				} satisfies writeHostedPackFx.Output;
			}),
		(temporary) =>
			fs
				.remove(temporary, {
					recursive: true,
					force: true,
				})
				.pipe(Effect.ignore),
	);
});
