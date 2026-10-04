import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, beforeEach, expect, it } from "vitest";
import { resizeVisualResourceFileFx } from "~/game-config-resource/fx/resizeVisualResourceFileFx";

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
	const target = join(root, "target.avif");
	const result = await Effect.runPromise(
		resizeVisualResourceFileFx({
			source,
			target,
			width: 512,
		}),
	);
	expect(result).toMatchObject({
		copied: true,
		cacheHit: false,
		bytes: original.byteLength,
	});
	expect(await readFile(target)).toEqual(original);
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
	const target = join(root, "first.avif");
	const cache = {
		directory: join(root, "cache"),
		version: "resize-policy",
	};
	const result = await Effect.runPromise(
		resizeVisualResourceFileFx({
			source,
			target,
			width: 512,
			cache,
		}),
	);
	expect(result).toMatchObject({
		copied: false,
		cacheHit: false,
	});
	expect(await sharp(target).metadata()).toMatchObject({
		width: 512,
		height: 512,
		hasAlpha: true,
	});
	expect(await sharp(target).raw().toBuffer()).toEqual(
		await sharp(source)
			.resize({
				width: 512,
				withoutEnlargement: true,
			})
			.raw()
			.toBuffer(),
	);
	const second = join(root, "second.avif");
	expect(
		await Effect.runPromise(
			resizeVisualResourceFileFx({
				source,
				target: second,
				width: 512,
				cache,
			}),
		),
	).toMatchObject({
		copied: false,
		cacheHit: true,
	});
	expect(await readFile(second)).toEqual(await readFile(target));
	expect(await readFile(source)).toEqual(original);
});
