import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, beforeEach, expect, it } from "vitest";
import { preparePackedArtworkFx } from "~/game-config-resource/fx/preparePackedArtworkFx";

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
	await sharp({
		create: {
			width: 16,
			height: 16,
			channels: 4,
			background: {
				r: 230,
				g: 80,
				b: 40,
				alpha: 0.5,
			},
		},
	})
		.avif({
			lossless: true,
			effort: 0,
		})
		.toFile(source);
	const original = await readFile(source);
	const result = await Effect.runPromise(
		preparePackedArtworkFx({
			source,
			width: 512,
		}),
	);
	expect(result).toMatchObject({
		resized: false,
		cacheHit: false,
		bytes: original.byteLength,
	});
	expect(result.source).toBe(source);
	expect(await readFile(source)).toEqual(original);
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
	await sharp(pixels, {
		raw: {
			width,
			height: width,
			channels: 4,
		},
	})
		.avif({
			lossless: true,
			chromaSubsampling: "4:4:4",
			effort: 0,
		})
		.toFile(source);
	const original = await readFile(source);

	const cache = {
		directory: join(root, "cache"),
		version: "resize-policy",
	};
	const result = await Effect.runPromise(
		preparePackedArtworkFx({
			source,
			width: 512,
			cache,
		}),
	);
	expect(result).toMatchObject({
		resized: true,
		cacheHit: false,
	});
	expect(await sharp(result.source).metadata()).toMatchObject({
		width: 512,
		height: 512,
		hasAlpha: true,
	});
	expect(await sharp(result.source).raw().toBuffer()).toEqual(
		await sharp(source)
			.resize({
				width: 512,
				withoutEnlargement: true,
			})
			.raw()
			.toBuffer(),
	);
	const second = await Effect.runPromise(
		preparePackedArtworkFx({
			source,
			width: 512,
			cache,
		}),
	);
	expect(second).toMatchObject({
		resized: true,
		cacheHit: true,
	});
	expect(second.source).toBe(result.source);
	expect(await readFile(source)).toEqual(original);
});
