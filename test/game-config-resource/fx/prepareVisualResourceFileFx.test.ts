import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, beforeEach, expect, it } from "vitest";

import { prepareVisualResourceFileFx } from "~/game-config-resource/fx/prepareVisualResourceFileFx";

let root = "";
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-visual-ingestion-"));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it.each([
	"png",
	"webp",
] as const)(
	"converts %s without resizing or changing RGBA, including invisible color",
	async (format) => {
		const pixels = Buffer.from([
			255,
			23,
			61,
			0,
			20,
			90,
			180,
			127,
			71,
			42,
			219,
			255,
			3,
			199,
			88,
			1,
			222,
			23,
			12,
			254,
			10,
			20,
			30,
			255,
		]);
		const encoder = sharp(pixels, {
			raw: {
				width: 3,
				height: 2,
				channels: 4,
			},
		});
		const input = await (format === "png"
			? encoder.png()
			: encoder.webp({
					lossless: true,
					exact: true,
				})
		).toBuffer();
		const source = join(root, `input.${format}`);
		const target = join(root, "converted.avif");
		await writeFile(source, input);
		const result = await Effect.runPromise(
			prepareVisualResourceFileFx({
				source,
				target,
				uid: "hero",
				type: "image",
			}),
		);
		expect(result.path).toBe(target);
		const stored = await readFile(result.path);
		expect(result.size).toBe(stored.byteLength);
		expect(await sharp(stored).metadata()).toMatchObject({
			format: "heif",
			compression: "av1",
			width: 3,
			height: 2,
		});
		expect(await sharp(stored).ensureAlpha().raw().toBuffer()).toEqual(pixels);
		expect(await readFile(source)).toEqual(input);
	},
);

it("preserves AVIF without decoding, another encoding pass or a temporary copy", async () => {
	const bytes = await sharp({
		create: {
			width: 3,
			height: 2,
			channels: 4,
			background: {
				r: 90,
				g: 120,
				b: 80,
				alpha: 0.4,
			},
		},
	})
		.avif({
			quality: 71,
		})
		.toBuffer();
	const source = join(root, "input.avif");
	const target = join(root, "unused.avif");
	await writeFile(source, bytes);
	const result = await Effect.runPromise(
		prepareVisualResourceFileFx({
			source,
			target,
			uid: "hero",
			type: "image",
		}),
	);
	expect(result).toEqual({
		path: source,
		size: bytes.byteLength,
	});
	expect(await readFile(source)).toEqual(bytes);
	await expect(access(target)).rejects.toBeDefined();
});

it("rejects non-square Artwork before publishing a converted target", async () => {
	const source = join(root, "input.jpg");
	const target = join(root, "unused.avif");
	await sharp({
		create: {
			width: 3,
			height: 2,
			channels: 3,
			background: "red",
		},
	})
		.jpeg()
		.toFile(source);
	await expect(
		Effect.runPromise(
			prepareVisualResourceFileFx({
				source,
				target,
				uid: "hero",
				type: "artwork",
			}),
		),
	).rejects.toThrow("could not be prepared");
	await expect(access(target)).rejects.toBeDefined();
});
