// @vitest-environment jsdom
import { Context, Effect, Option } from "effect";
import { NoColorSpace } from "three/webgpu";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
const MaterialUids = {
	sourceMaterial: 301,
	sourceArtwork: 302,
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
