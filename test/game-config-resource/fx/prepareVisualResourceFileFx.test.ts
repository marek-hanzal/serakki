import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { alphaWebp, createTestImage, readTestImage } from "~test/image-processing/testImage";
import { afterEach, beforeEach, expect, it } from "vitest";

import { prepareVisualResourceFileFx } from "~/game-config-resource/fx/prepareVisualResourceFileFx";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";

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
		const input =
			format === "png"
				? await createTestImage({
						width: 3,
						height: 2,
						format,
						pixels,
					})
				: alphaWebp;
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
		expect(await readTestImage(stored)).toMatchObject({
			width: 3,
			height: 2,
		});
		expect((await readTestImage(stored)).bytes).toEqual(pixels);
		expect(await readFile(source)).toEqual(input);
	},
);

it("preserves AVIF without decoding, another encoding pass or a temporary copy", async () => {
	const bytes = await createTestImage({
		width: 3,
		height: 2,
		color: [
			90,
			120,
			80,
			102,
		],
	});
	const source = join(root, "input.avif");
	const target = join(root, "unused.avif");
	await writeFile(source, bytes);
	const result = await Effect.runPromise(
		prepareVisualResourceFileFx({
			source,
			target,
			uid: "hero",
			type: "image",
		}).pipe(
			Effect.provideService(ImageProcessing, {
				bakeMaterialFx: () => Effect.die("Unexpected Material bake"),
				processFx: () => Effect.die("Admitted Image AVIF bytes must bypass the codec."),
			}),
		),
	);
	expect(result).toEqual({
		path: source,
		size: bytes.byteLength,
	});
	expect(await readFile(source)).toEqual(bytes);
	await expect(access(target)).rejects.toBeDefined();
});

it("rejects non-square Artwork before publishing a converted target", async () => {
	const source = join(root, "input.png");
	const target = join(root, "unused.avif");
	await writeFile(
		source,
		await createTestImage({
			width: 3,
			height: 2,
			format: "png",
		}),
	);
	await expect(
		Effect.runPromise(
			prepareVisualResourceFileFx({
				source,
				target,
				uid: "hero",
				type: "artwork",
			}),
		),
	).rejects.toThrow("must be square");
	await expect(access(target)).rejects.toBeDefined();
});

it("stages the validated Artwork bytes even if the selected AVIF is overwritten during decoding", async () => {
	const source = join(root, "input.avif");
	const target = join(root, "prepared.avif");
	const bytes = await createTestImage({
		width: 2,
		height: 2,
	});
	await writeFile(source, bytes);
	const result = await Effect.runPromise(
		prepareVisualResourceFileFx({
			source,
			target,
			uid: "artwork",
			type: "artwork",
		}).pipe(
			Effect.provideService(ImageProcessing, {
				bakeMaterialFx: () => Effect.die("Unexpected Material bake"),
				processFx: (input) =>
					Effect.promise(async () => {
						expect(input.bytes).toEqual(bytes);
						const decoded = await readTestImage(input.bytes);
						await writeFile(source, "changed during decoding");
						return decoded;
					}),
			}),
		),
	);
	expect(result).toEqual({
		path: target,
		size: bytes.byteLength,
	});
	expect(await readFile(result.path)).toEqual(bytes);
});
