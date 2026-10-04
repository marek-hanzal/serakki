import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, beforeEach, expect, it } from "vitest";

import { normalizeVisualResourceFileFx } from "~/game-config-resource/fx/normalizeVisualResourceFileFx";

let root = "";
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-visual-export-"));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it.each([
	{
		type: "artwork",
		width: 520,
		height: 520,
		expectedWidth: 512,
		expectedHeight: 512,
	},
	{
		type: "artwork",
		width: 16,
		height: 16,
		expectedWidth: 16,
		expectedHeight: 16,
	},
	{
		type: "image",
		width: 520,
		height: 20,
		expectedWidth: 520,
		expectedHeight: 20,
	},
] as const)(
	"packs $type at $width × $height without losing transparency",
	async ({ type, width, height, expectedWidth, expectedHeight }) => {
		const pixels = Buffer.alloc(width * height * 4);
		for (let index = 0; index < pixels.length; index += 4) {
			const x = (index / 4) % width;
			pixels[index] = 230;
			pixels[index + 1] = 80;
			pixels[index + 2] = 40;
			pixels[index + 3] = 255;
			if (x < (width * 2) / 3) pixels[index + 3] = 128;
			if (x < width / 3) pixels[index + 3] = 0;
		}
		const source = join(root, "source.avif");
		const target = join(root, "packed.avif");
		await sharp(pixels, {
			raw: {
				width,
				height,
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
		const bytes = await Effect.runPromise(
			normalizeVisualResourceFileFx(source, target, "hero", type),
		);
		const packed = await readFile(target);
		expect(bytes.bytes).toBe(packed.byteLength);
		expect(await sharp(packed).metadata()).toMatchObject({
			format: "heif",
			compression: "av1",
			width: expectedWidth,
			height: expectedHeight,
			hasAlpha: true,
		});
		const alpha = await sharp(packed).extractChannel("alpha").raw().toBuffer();
		expect(alpha[0]).toBe(0);
		expect(alpha[expectedWidth - 1]).toBe(255);
		expect(alpha[Math.floor(expectedWidth / 2)]).toBeGreaterThan(100);
		expect(alpha[Math.floor(expectedWidth / 2)]).toBeLessThan(155);
		expect(await readFile(source)).toEqual(original);
	},
);

it("rejects rectangular Artwork while leaving the same shape valid for Image", async () => {
	const source = join(root, "source.avif");
	await sharp({
		create: {
			width: 8,
			height: 4,
			channels: 4,
			background: "red",
		},
	})
		.avif({
			lossless: true,
			effort: 0,
		})
		.toFile(source);
	await expect(
		Effect.runPromise(
			normalizeVisualResourceFileFx(source, join(root, "artwork.avif"), "hero", "artwork"),
		),
	).rejects.toThrow("could not be normalized");
});

it("keeps Artwork and Image conversion identities separate and still rejects a damaged current source", async () => {
	const source = join(root, "source.avif");
	await sharp({
		create: {
			width: 520,
			height: 520,
			channels: 4,
			background: "red",
		},
	})
		.avif({
			effort: 0,
		})
		.toFile(source);
	const cache = {
		directory: join(root, "cache"),
		version: "normalization-policy",
	};
	const artwork = await Effect.runPromise(
		normalizeVisualResourceFileFx(
			source,
			join(root, "artwork.avif"),
			"same-uid",
			"artwork",
			cache,
		),
	);
	const image = await Effect.runPromise(
		normalizeVisualResourceFileFx(source, join(root, "image.avif"), "same-uid", "image", cache),
	);
	expect(artwork.cacheHit).toBe(false);
	expect(image.cacheHit).toBe(false);
	expect(await sharp(join(root, "artwork.avif")).metadata()).toMatchObject({
		width: 512,
		height: 512,
	});
	expect(await sharp(join(root, "image.avif")).metadata()).toMatchObject({
		width: 520,
		height: 520,
	});
	expect(
		(
			await Effect.runPromise(
				normalizeVisualResourceFileFx(
					source,
					join(root, "again.avif"),
					"same-uid",
					"image",
					cache,
				),
			)
		).cacheHit,
	).toBe(true);
	await writeFile(source, "damaged current source");
	await expect(
		Effect.runPromise(
			normalizeVisualResourceFileFx(
				source,
				join(root, "invalid.avif"),
				"same-uid",
				"image",
				cache,
			),
		),
	).rejects.toThrow("could not be normalized");
});
