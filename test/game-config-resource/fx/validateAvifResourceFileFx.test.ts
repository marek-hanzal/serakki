import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, beforeEach, expect, it } from "vitest";

import { validateAvifResourceFileFx } from "~/game-config-resource/fx/validateAvifResourceFileFx";

let root = "";
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-avif-admission-"));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("rejects WebP bytes disguised as canonical AVIF", async () => {
	const path = join(root, "disguised.avif");
	await sharp({
		create: {
			width: 4,
			height: 4,
			channels: 4,
			background: "red",
		},
	})
		.webp()
		.toFile(path);
	await expect(Effect.runPromise(validateAvifResourceFileFx(path, "disguised"))).rejects.toThrow(
		"must decode as a valid AVIF",
	);
});

it("decodes the pixel body instead of admitting only readable AVIF metadata", async () => {
	const path = join(root, "truncated.avif");
	const source = join(root, "complete.avif");
	const pixels = Buffer.from(
		Array.from(
			{
				length: 32 * 32 * 4,
			},
			(_, index) => index % 251,
		),
	);
	await sharp(pixels, {
		raw: {
			width: 32,
			height: 32,
			channels: 4,
		},
	})
		.avif({
			lossless: true,
			chromaSubsampling: "4:4:4",
			effort: 0,
		})
		.toFile(source);
	const complete = await readFile(source);
	const bytes = complete.subarray(0, complete.byteLength - 64);
	await writeFile(path, bytes);
	expect(await sharp(path).metadata()).toMatchObject({
		format: "heif",
		compression: "av1",
		width: 32,
		height: 32,
	});
	await expect(Effect.runPromise(validateAvifResourceFileFx(path, "truncated"))).rejects.toThrow(
		"must decode as a valid AVIF",
	);
});
