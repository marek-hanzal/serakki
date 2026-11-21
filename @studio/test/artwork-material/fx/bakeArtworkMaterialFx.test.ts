// long-file: 336 lines; three bakeArtworkMaterialFx scenarios on one native bake runner: channels and Glow, alpha bounds, and wax diffusion; the bulk is literal source images.
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createTestImage, readTestImage } from "~test/image-processing/testImage";
import { bakeArtworkMaterialFx } from "~studio/artwork-material/fx/bakeArtworkMaterialFx";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { withNodeImageProcessingFx } from "~studio/image-processing/fx/withNodeImageProcessingFx";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
const Uids = {
	baked: 6001,
	base: 6002,
	normal: 6003,
	roughness: 6004,
	metallic: 6005,
	glow: 6006,
	offset: 6007,
	mask: 6008,
	thickness: 6009,
	wax: 6010,
};

const runBake = (material: MaterialSchema.Type, sources: ReadonlyMap<number, Uint8Array>) =>
	Effect.runPromise(
		Effect.scoped(
			withNodeImageProcessingFx(
				bakeArtworkMaterialFx({
					material,
					readSourceFx: (uid) => {
						const bytes = sources.get(uid);
						return bytes === undefined
							? Effect.fail(new Error(`Missing source ${uid}`))
							: Effect.succeed(bytes);
					},
				}),
			),
		),
	);

it("bakes exact prepared AVIFs, scalar channels, alpha geometry and weak independent f16 Glow in the native worker", async () => {
	const source = await createTestImage({
		width: 8,
		height: 8,
		color: [
			230,
			80,
			40,
			0,
		],
	});
	const roughness = await createTestImage({
		width: 2,
		height: 2,
		pixels: Uint8Array.from([
			0,
			0,
			0,
			255,
			255,
			255,
			255,
			255,
			0,
			0,
			0,
			255,
			255,
			255,
			255,
			255,
		]),
	});
	const metallic = await createTestImage({
		width: 4,
		height: 4,
		color: [
			64,
			64,
			64,
			255,
		],
	});
	const normal = await createTestImage({
		width: 8,
		height: 8,
		color: [
			128,
			128,
			255,
			255,
		],
	});
	const glow = await createTestImage({
		width: 8,
		height: 8,
		color: [
			2,
			3,
			4,
			255,
		],
	});
	const material: MaterialSchema.Type = {
		...createTestMaterial(Uids.baked, Uids.base),
		normal: {
			artworkUid: Uids.normal,
			strength: 1,
			influence: 1,
		},
		roughness: {
			artworkUid: Uids.roughness,
			factor: 0.65,
		},
		metallic: {
			artworkUid: Uids.metallic,
			factor: 0.5,
		},
		emissive: {
			artworkUid: Uids.glow,
			color: "#FFFFFF",
			intensity: 1,
			bloom: {
				intensity: 1,
				radius: 0.2,
			},
		},
		glow: {
			scale: 1,
			artworkUid: Uids.glow,
			color: "#FFFFFF",
			intensity: 1,
			offset: {
				x: 10,
				y: 0,
			},
			bloom: {
				intensity: 1,
				radius: 0.2,
			},
		},
	};
	const sources = new Map([
		[
			Uids.base,
			source,
		],
		[
			Uids.normal,
			normal,
		],
		[
			Uids.roughness,
			roughness,
		],
		[
			Uids.metallic,
			metallic,
		],
		[
			Uids.glow,
			glow,
		],
	]);
	const bake = await runBake(material, sources);
	const surface = await readTestImage(bake.textures.surface!);
	expect(
		[
			...surface.bytes.filter((_, i) => i % 4 === 0),
		].slice(0, 4),
	).toEqual([
		0,
		64,
		191,
		255,
	]);
	expect([
		...surface.bytes.filter((_, i) => i % 4 === 1),
	]).toEqual(Array(16).fill(64));
	expect([
		...surface.bytes.filter((_, i) => i % 4 === 2),
	]).toEqual(Array(16).fill(255));
	const emission = new Uint16Array(Uint8Array.from(bake.textures.bloom!).buffer);
	const halo = new Uint16Array(Uint8Array.from(bake.textures.glowBloom!).buffer);
	expect(
		[
			...emission,
		].some((value, index) => index % 4 !== 3 && value !== 0),
	).toBe(false);
	expect(
		[
			...halo,
		].some((value, index) => index % 4 !== 3 && value > 0 && value < 1024),
	).toBe(true);
	expect(
		[
			...halo,
		].every((value, index) => index % 4 !== 3 || value === 0x3c00),
	).toBe(true);
	expect(bake.data.alphaBounds).toEqual({
		left: 0,
		top: 0,
		right: 1,
		bottom: 1,
	});
	const mask = await readTestImage(bake.textures.mask!);
	expect(
		[
			...mask.bytes,
		]
			.filter((_, i) => i % 4 !== 3)
			.every((value) => value === 0),
	).toBe(true);
});

it("bakes visible alpha bounds in both axes for placement without runtime scanning", async () => {
	const pixels = new Uint8Array(8 * 8 * 4);
	for (let y = 1; y < 6; y++)
		for (let x = 2; x < 7; x++)
			pixels.set(
				[
					255,
					80,
					30,
					255,
				],
				(y * 8 + x) * 4,
			);
	const source = await createTestImage({
		width: 8,
		height: 8,
		pixels,
	});
	const bake = await runBake(
		createTestMaterial(Uids.offset, Uids.base),
		new Map([
			[
				Uids.base,
				source,
			],
		]),
	);
	expect(bake.data.alphaBounds).toEqual({
		left: 2 / 8,
		top: 1 / 8,
		right: 7 / 8,
		bottom: 6 / 8,
	});
	const image = await readTestImage(bake.textures.mask!);
	expect(image.width).toBe(bake.data.mask.width + 2 * bake.data.mask.padding);
	expect(image.height).toBe(bake.data.mask.height + 2 * bake.data.mask.padding);
	const shadow = image.bytes.filter((_, index) => index % 4 === 0);
	const contact = image.bytes.filter((_, index) => index % 4 === 1);
	expect(shadow.some((value) => value > 0 && value < 255)).toBe(true);
	expect(contact.some((value) => value > 0 && value < 255)).toBe(true);
	expect(contact).not.toEqual(shadow);
	expect(image.bytes.every((value, index) => index % 4 !== 2 || value === 0)).toBe(true);
	expect(image.bytes.every((value, index) => index % 4 !== 3 || value === 255)).toBe(true);
});

it("bakes diffusion across thin and thick wax without lighting an opaque neighboring material", async () => {
	const strip = (valueFn: (x: number) => number) =>
		createTestImage({
			width: 16,
			height: 16,
			pixels: Uint8Array.from(
				Array.from(
					{
						length: 256,
					},
					(_, i) => {
						const value = valueFn(i % 16);
						return [
							value,
							value,
							value,
							255,
						];
					},
				).flat(),
			),
		});
	const [base, mask, thickness] = await Promise.all([
		strip(() => 255),
		strip((x) => (x < 8 ? 255 : 0)),
		strip((x) => (x < 4 ? 0 : 255)),
	]);
	const sources = new Map([
		[
			Uids.base,
			base,
		],
		[
			Uids.mask,
			mask,
		],
		[
			Uids.thickness,
			thickness,
		],
	]);
	const translucency = {
		artworkUid: Uids.mask,
		thicknessArtworkUid: Uids.thickness,
		strength: 1,
		density: 2,
		radius: 0.1,
	};
	const material = createTestMaterial(Uids.wax, Uids.base);
	const [sharp, soft] = await Promise.all([
		runBake(
			{
				...material,
				translucency: {
					...translucency,
					radius: 0,
				},
			},
			sources,
		),
		runBake(
			{
				...material,
				translucency,
			},
			sources,
		),
	]);
	const [direct, scattered] = await Promise.all([
		readTestImage(sharp.textures.transmission!),
		readTestImage(soft.textures.transmission!),
	]);
	const energy = (bytes: Uint8Array, x: number) => bytes[(8 * 16 + x) * 4 + 2]!;
	expect(energy(direct.bytes, 2)).toBeGreaterThan(245);
	expect(energy(direct.bytes, 5)).toBeLessThan(40);
	expect(energy(scattered.bytes, 5)).toBeGreaterThan(energy(direct.bytes, 5));
	expect(energy(scattered.bytes, 8)).toBe(0);
});
