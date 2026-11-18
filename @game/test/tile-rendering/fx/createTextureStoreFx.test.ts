// @vitest-environment jsdom
import { Context, Effect, Option } from "effect";
import { HalfFloatType, NoColorSpace } from "three/webgpu";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
const MaterialUids = {
	sourceMaterial: 301,
	sourceArtwork: 302,
	dataApplicationOctetStreamAMaterial: 303,
	dataApplicationOctetStreamAArtwork: 304,
	dataApplicationOctetStreamBMaterial: 305,
	dataApplicationOctetStreamBArtwork: 306,
};

const decode = vi.fn<() => Promise<ImageBitmap>>();
const stores: TextureStore[] = [];
beforeEach(() => {
	vi.stubGlobal(
		"createImageBitmap",
		decode.mockReset().mockImplementation(async () => ({
			width: 2,
			height: 2,
			close: vi.fn(),
		})),
	);
});
afterEach(async () => {
	for (const store of stores.splice(0)) await Effect.runPromise(store.closeFx);
	vi.unstubAllGlobals();
});

it("shares versioned images in their acquisition Context and keeps independent Material pins", async () => {
	const ExecutionHost = Context.Service<object>("TextureStore.test.host"),
		selected = {},
		observed: object[] = [];
	const source: MediaUrl = {
		key: "shared",
		useFx: (consumeFx) =>
			Effect.contextWith((context: Context.Context<never>) => {
				const host = Context.getOption(context, ExecutionHost);
				if (Option.isSome(host)) observed.push(host.value);
				return consumeFx("data:application/octet-stream,shared");
			}),
	};
	const store = Effect.runSync(
		createTextureStoreFx(16).pipe(Effect.provideService(ExecutionHost, selected)),
	);
	stores.push(store);
	const material: ArtworkMaterial = {
		...createTestArtworkMaterial({
			materialUid: MaterialUids.sourceMaterial,
			artworkUid: MaterialUids.sourceArtwork,
			albedo: source,
		}),
		definition: {
			...createTestArtworkMaterial({
				materialUid: MaterialUids.sourceMaterial,
				artworkUid: MaterialUids.sourceArtwork,
				albedo: source,
			}).definition,
			baked: {
				resources: {
					mask: 701,
					bloom: 702,
				},
				alphaBounds: {
					left: 0.1,
					top: 0.2,
					right: 0.8,
					bottom: 0.9,
				},
				mask: {
					width: 2,
					height: 3,
					padding: 1,
				},
			},
		},
		mask: {
			...source,
			key: "shared.mask",
		},
	};
	const first = store.acquireMaterialFn(material, {
			shadow: true,
		}),
		second = store.acquireMaterialFn(material, {
			shadow: true,
		});
	const texture = await Effect.runPromise(
		first.textureFx.pipe(Effect.provideService(ExecutionHost, {})),
	);
	expect(await Effect.runPromise(second.textureFx)).toBe(texture);
	const mask = await Effect.runPromise(first.maskTextureFx);
	if (mask === undefined) throw Error("Missing shared Material mask");
	expect(mask).toEqual({
		texture: mask.texture,
		...material.definition.baked?.mask,
	});
	expect((await Effect.runPromise(second.maskTextureFx))?.texture).toBe(mask.texture);
	expect(mask.texture.colorSpace).toBe(NoColorSpace);
	expect(decode).toHaveBeenCalledTimes(2);
	const dispose = vi.spyOn(texture, "dispose");
	const disposeMask = vi.spyOn(mask.texture, "dispose");
	expect(observed).toEqual([
		selected,
		selected,
	]);
	first.releaseFn();
	expect(dispose).not.toHaveBeenCalled();
	expect(disposeMask).not.toHaveBeenCalled();
	second.releaseFn();
	await Effect.runPromise(store.closeFx);
	expect(dispose).toHaveBeenCalledOnce();
	expect(disposeMask).toHaveBeenCalledOnce();
});
it("counts flat f16 texture bytes in the decoded idle budget", async () => {
	const store = Effect.runSync(createTextureStoreFx(32));
	stores.push(store);
	const first = store.acquireMaterialFn(
			createTestArtworkMaterial({
				materialUid: MaterialUids.dataApplicationOctetStreamAMaterial,
				artworkUid: MaterialUids.dataApplicationOctetStreamAArtwork,
				albedo: "data:application/octet-stream,a",
			}),
		),
		a = await Effect.runPromise(first.textureFx);
	const disposeA = vi.spyOn(a, "dispose");
	first.releaseFn();
	const bytes = new Uint8Array(
		new Uint16Array([
			1,
			2,
			3,
			0x3c00,
		]).buffer,
	);
	const material: ArtworkMaterial = {
		...createTestArtworkMaterial({
			materialUid: MaterialUids.dataApplicationOctetStreamBMaterial,
			artworkUid: MaterialUids.dataApplicationOctetStreamBArtwork,
			albedo: "data:application/octet-stream,b",
		}),
		definition: {
			...createTestArtworkMaterial({
				materialUid: MaterialUids.dataApplicationOctetStreamBMaterial,
				artworkUid: MaterialUids.dataApplicationOctetStreamBArtwork,
				albedo: "data:application/octet-stream,b",
			}).definition,
			baked: {
				resources: {
					mask: 701,
					bloom: 702,
				},
				alphaBounds: {
					left: 0,
					top: 0,
					right: 1,
					bottom: 1,
				},
				mask: {
					width: 1,
					height: 1,
					padding: 0,
				},
				bloom: {
					width: 1,
					height: 1,
				},
			},
			emissive: {
				color: "#FFFFFF",
				intensity: 1,
				bloom: {
					intensity: 1,
					radius: 0.2,
				},
			},
		},
		bloom: `data:application/octet-stream;base64,${btoa(String.fromCharCode(...bytes))}`,
	};
	const second = store.acquireMaterialFn(material),
		b = await Effect.runPromise(second.textureFx),
		halo = await Effect.runPromise(second.bloomTextureFx!);
	const disposeB = vi.spyOn(b, "dispose");
	expect(halo?.type).toBe(HalfFloatType);
	second.releaseFn();
	await vi.waitFor(() => expect(disposeA).toHaveBeenCalledOnce());
	expect(disposeB).not.toHaveBeenCalled();
	await Effect.runPromise(store.closeFx);
	expect(disposeB).toHaveBeenCalledOnce();
});
