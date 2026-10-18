import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { createTestImage, readTestImage } from "~test/image-processing/testImage";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";
import { afterEach, beforeEach, expect, it } from "vitest";
import { prepareGameArtworkFx } from "~/game-config-resource/fx/prepareGameArtworkFx";

let root = "";
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-visual-resize-"));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("preserves exact AVIF bytes when the delivery target needs no resize", async () => {
	const source = join(root, "source.avif");
	await writeFile(
		source,
		await createTestImage({
			width: 16,
			height: 16,
			color: [
				230,
				80,
				40,
				128,
			],
		}),
	);
	const original = await readFile(source);
	const cache = {
		directory: join(root, "cache"),
	};
	const result = await Effect.runPromise(
		prepareGameArtworkFx({
			source,
			width: 512,
			cache,
		}),
	);
	expect(result).toMatchObject({
		resized: false,
		cacheHit: false,
		bytes: original.byteLength,
	});
	expect(result.source).toBe(source);
	expect(await readFile(source)).toEqual(original);
	const entries = await readdir(cache.directory);
	expect(entries).toHaveLength(1);
	expect((await stat(join(cache.directory, entries[0]!))).size).toBe(0);
	const reused = await Effect.runPromise(
		prepareGameArtworkFx({
			source,
			width: 512,
			cache,
		}).pipe(
			Effect.provideService(ImageProcessing, {
				processFx: () => Effect.die("Warm Artwork cache must skip the codec."),
			}),
		),
	);
	expect(reused).toMatchObject({
		source,
		resized: false,
		cacheHit: true,
	});
});

it("returns usable delivery bytes when the cache directory is unavailable", async () => {
	const source = join(root, "source.avif");
	await writeFile(
		source,
		await createTestImage({
			width: 520,
			height: 520,
			color: [
				230,
				80,
				40,
				128,
			],
		}),
	);
	const cache = join(root, "cache-is-a-file");
	await writeFile(cache, "unavailable");
	const prepared = await Effect.runPromise(
		prepareGameArtworkFx({
			source,
			width: 512,
			cache: {
				directory: cache,
			},
		}),
	);
	expect(prepared).toMatchObject({
		resized: true,
		cacheHit: false,
	});
	expect(await readTestImage(prepared.source)).toMatchObject({
		width: 512,
		height: 512,
	});
});

it("only resizes admitted pixels and reuses that exact resized output", async () => {
	const width = 520;
	const pixels = Buffer.alloc(width * width * 4);
	for (let index = 0; index < pixels.length; index += 4) {
		pixels[index] = (index / 4) % 251;
		pixels[index + 1] = 80;
		pixels[index + 2] = 40;
		pixels[index + 3] = (index / 4) % 256;
	}
	const source = join(root, "source.avif");
	await writeFile(
		source,
		await createTestImage({
			width,
			height: width,
			pixels,
		}),
	);
	const original = await readFile(source);

	const cache = {
		directory: join(root, "cache"),
	};
	const result = await Effect.runPromise(
		prepareGameArtworkFx({
			source,
			width: 512,
			cache,
		}),
	);
	expect(result).toMatchObject({
		resized: true,
		cacheHit: false,
	});
	expect(await readTestImage(result.source)).toMatchObject({
		width: 512,
		height: 512,
	});
	const decoded = await readTestImage(result.source);
	expect(decoded.bytes.length).toBe(512 * 512 * 4);
	expect(decoded.bytes.some((channel, index) => index % 4 === 3 && channel < 255)).toBe(true);
	const second = await Effect.runPromise(
		prepareGameArtworkFx({
			source,
			width: 512,
			cache,
		}).pipe(
			Effect.provideService(ImageProcessing, {
				processFx: () => Effect.die("Warm Artwork cache must skip the codec."),
			}),
		),
	);
	expect(second).toMatchObject({
		resized: true,
		cacheHit: true,
	});
	expect(second.source).toEqual(result.source);
	expect((await readTestImage(second.source)).bytes).toEqual(decoded.bytes);
	expect(await readFile(source)).toEqual(original);
});
