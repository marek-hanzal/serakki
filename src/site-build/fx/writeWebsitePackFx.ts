import { Effect, FileSystem, Path } from "effect";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { GameDirectory } from "~/game-directory/type/GameDirectory";
import { copyGameDirectoryFx } from "~/game-directory/fx/copyGameDirectoryFx";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";

export namespace writeWebsitePackFx {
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

/** Publishes exact Build bytes, sharing content-addressed media only within one project. */
export const writeWebsitePackFx = Effect.fn("writeWebsitePackFx")(function* ({
	directory,
	baseUrl,
	outputDirectory,
}: writeWebsitePackFx.Props) {
	const fs = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const base = yield* Effect.try(() => {
		const url = new URL(baseUrl);
		if (
			// biome-ignore lint/plugin/review-long-condition: Only a plain HTTP(S) base is safe for joining generated resource paths. Query, fragment and credentials each invalidate it.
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
	const prefix = encodeGameProjectFileStemFn(directory.packageId);
	const relative = `${prefix}/pack.json`;
	const project = path.dirname(path.join(outputDirectory, relative));
	// Join non-abortable root creation before cancellation releases the caller's output.
	yield* fs
		.makeDirectory(outputDirectory, {
			recursive: true,
		})
		.pipe(Effect.uninterruptible);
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
				const manifest = path.join(temporary, "pack.json");
				const source = yield* fs.readFileString(manifest);
				const pack = yield* Effect.try(() => GamePackSchema.parse(JSON.parse(source)));
				const destination = path.join(project, "pack.json");
				const assets = path.join(project, "assets");
				// Join each accepted native mutation before releasing its private source tree.
				yield* fs
					.makeDirectory(assets, {
						recursive: true,
					})
					.pipe(Effect.uninterruptible);
				// The private copy has verified every body. Move those exact bytes before
				// publishing the manifest; unchanged resources retain their URL across publications.
				for (const resource of copied.resources) {
					const source = path.join(temporary, path.basename(resource.path));
					yield* fs
						.rename(
							source,
							path.join(assets, `${resource.version}${path.extname(resource.path)}`),
						)
						.pipe(Effect.uninterruptible);
				}
				yield* fs.rename(manifest, destination).pipe(Effect.uninterruptible);
				const url = yield* Effect.try(
					() => new URL(relative.split("/").map(encodeURIComponent).join("/"), base).href,
				);
				return {
					pack,
					hash,
					url,
				} satisfies writeWebsitePackFx.Output;
			}),
		(temporary) =>
			fs.remove(temporary, {
				recursive: true,
				force: true,
			}),
	);
});
