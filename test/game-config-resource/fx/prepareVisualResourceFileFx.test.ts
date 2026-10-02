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

it("converts PNG once without resizing or changing RGBA, including invisible color", async () => {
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
	const png = await sharp(pixels, {
		raw: {
			width: 3,
			height: 2,
			channels: 4,
		},
	})
		.png()
		.toBuffer();
	const source = join(root, "input.png");
	const target = join(root, "converted.webp");
	await writeFile(source, png);
	const result = await Effect.runPromise(
		prepareVisualResourceFileFx({
			source,
			target,
			uid: "hero",
		}),
	);
	expect(result.path).toBe(target);
	const stored = await readFile(result.path);
	expect(result.size).toBe(stored.byteLength);
	expect(await sharp(stored).metadata()).toMatchObject({
		format: "webp",
		width: 3,
		height: 2,
	});
	expect(await sharp(stored).ensureAlpha().raw().toBuffer()).toEqual(pixels);
	expect(await readFile(source)).toEqual(png);
});

it("admits WebP without another encoding pass or a temporary copy", async () => {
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
		.webp({
			quality: 71,
		})
		.toBuffer();
	const source = join(root, "input.webp");
	const target = join(root, "unused.webp");
	await writeFile(source, bytes);
	const result = await Effect.runPromise(
		prepareVisualResourceFileFx({
			source,
			target,
			uid: "hero",
		}),
	);
	expect(result).toEqual({
		path: source,
		size: bytes.byteLength,
	});
	expect(await readFile(source)).toEqual(bytes);
	await expect(access(target)).rejects.toBeDefined();
});
