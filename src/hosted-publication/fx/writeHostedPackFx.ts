import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, readFile, stat } from "node:fs/promises";
import { Effect, FileSystem, Path } from "effect";
import sharp from "sharp";
import { ArtworkLimits } from "~/game-config-resource/constant/ArtworkLimits";
import { ResourceProcessingConcurrency } from "~/game-config-resource/constant/ResourceProcessingConcurrency";
import { prepareCachedVisualResourceFx } from "~/game-config-resource/fx/prepareCachedVisualResourceFx";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { GameDirectory } from "~/game-directory/type/GameDirectory";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";

export namespace writeHostedPackFx {
	export interface Props {
		readonly directory: GameDirectory;
		/** A public HTTP base, optionally mounted below a local preview path. */
		readonly baseUrl: string;
		/** The pack storage root; this operation never removes existing releases. */
		readonly outputDirectory: string;
		readonly visualCache?: {
			readonly directory: string;
		};
		/** The public site explicitly trades source fidelity for smaller web delivery. */
		readonly visualQuality?: number;
	}
	export interface Output {
		readonly pack: GamePackSchema.Type;
		readonly hash: string;
		readonly url: string;
	}
}

const hashResourceFx = (source: string) =>
	Effect.tryPromise(async () => {
		const hash = createHash("sha256");
		for await (const chunk of createReadStream(source)) hash.update(chunk);
		return hash.digest("hex");
	});

const resourceUrlFn = (base: string, relative: string) =>
	new URL(relative.split("/").map(encodeURIComponent).join("/"), base).href;

/** Config releases and project media have independent content identity shared by Game and Site. */
export const writeHostedPackFx = Effect.fn("writeHostedPackFx")(function* ({
	directory,
	baseUrl,
	outputDirectory,
	visualCache,
	visualQuality,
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
	if (
		visualQuality !== undefined &&
		(!Number.isInteger(visualQuality) || visualQuality < 1 || visualQuality > 100)
	)
		return yield* Effect.fail(
			new Error("Hosted visual quality must be an integer from 1 to 100."),
		);
	const output = path.resolve(outputDirectory);
	const prefix = `public/${encodeGameProjectFileStemFn(directory.packageId)}`;
	const version = yield* Effect.tryPromise(async () =>
		createHash("sha256")
			.update(await readFile("src/hosted-publication/fx/writeHostedPackFx.ts"))
			.update(await readFile("src/game-config-resource/fx/prepareCachedVisualResourceFx.ts"))
			.digest("hex"),
	);
	const cache = {
		directory: visualCache?.directory ?? path.join(directory.root, ".cache", "hosted-media"),
		version,
	};
	yield* fs.makeDirectory(output, {
		recursive: true,
	});
	const resources = yield* Effect.forEach(
		directory.resources,
		(resource) =>
			Effect.gen(function* () {
				const temporary = yield* fs.makeTempDirectoryScoped({
					directory: output,
					prefix: ".pending-media-",
				});
				const snapshot = path.join(temporary, "media");
				const extension = path.extname(resource.path).toLowerCase();
				const visual = resource.type === "artwork" || resource.type === "image";
				let hash: string;
				let size: number;
				let publishedExtension = extension;
				if (visual && (extension !== ".avif" || visualQuality !== undefined)) {
					const recipe = {
						width:
							resource.type === "artwork"
								? ArtworkLimits.packedMaxDimension
								: undefined,
						quality: visualQuality ?? 60,
						effort: 2,
						chromaSubsampling: "4:4:4",
					} as const;
					const prepared = yield* prepareCachedVisualResourceFx({
						source: resource.path,
						cache,
						recipe,
						encodeFn: (input) => {
							const image = sharp(input);
							if (recipe.width !== undefined)
								image.resize({
									width: recipe.width,
									withoutEnlargement: true,
								});
							return image
								.avif({
									quality: recipe.quality,
									effort: recipe.effort,
									chromaSubsampling: recipe.chromaSubsampling,
								})
								.toBuffer();
						},
					});
					hash = prepared.contentHash;
					size = prepared.bytes;
					yield* fs.writeFile(snapshot, prepared.body);
					publishedExtension = ".avif";
				} else {
					// Hash the accepted copy, so a concurrent source edit cannot relabel different bytes.
					yield* Effect.tryPromise(() => copyFile(resource.path, snapshot));
					hash = yield* hashResourceFx(snapshot);
					size = yield* Effect.tryPromise(async () => (await stat(snapshot)).size);
				}
				const relative = `${prefix}/media/${hash}${publishedExtension}`;
				const target = path.join(output, relative);
				yield* fs.makeDirectory(path.dirname(target), {
					recursive: true,
				});
				yield* fs.rename(snapshot, target);
				return {
					uid: resource.uid,
					type: resource.type,
					title: resource.metadata.title,
					size,
					version: hash,
					url: resourceUrlFn(base, relative),
				};
			}).pipe(Effect.scoped, Effect.uninterruptible),
		{
			concurrency: ResourceProcessingConcurrency,
		},
	);
	const pack = yield* Effect.try(() =>
		GamePackSchema.parse({
			projectId: directory.packageId,
			version: directory.version,
			serakki: directory.serakki,
			projectRevision: directory.projectRevision,
			config: directory.config,
			resources,
		}),
	);
	const serialized = JSON.stringify(pack);
	const hash = createHash("sha256").update(serialized).digest("hex");
	const relative = `${prefix}/releases/${hash}/pack.json`;
	yield* fs.makeDirectory(path.dirname(path.join(output, relative)), {
		recursive: true,
	});
	yield* fs.writeFileString(path.join(output, relative), serialized);
	return {
		pack,
		hash,
		url: resourceUrlFn(base, relative),
	} satisfies writeHostedPackFx.Output;
});
