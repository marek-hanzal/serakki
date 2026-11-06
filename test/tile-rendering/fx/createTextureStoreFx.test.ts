// @vitest-environment jsdom
import { Context, Effect, Option } from "effect";
import { HalfFloatType, type Texture } from "three/webgpu";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	createTestTexture,
	isTestTextureDisposed,
} from "~test/tile-rendering/support/createTestTexture";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

const assets = vi.hoisted(() => ({
	load: vi.fn<(url: string) => Promise<Texture>>(),
}));
vi.mock("three/webgpu", async (original) => ({
	...(await original<typeof import("three/webgpu")>()),
	TextureLoader: class {
		loadAsync(url: string) {
			return assets.load(url);
		}
	},
}));
const stores: TextureStore[] = [];
beforeEach(() => {
	assets.load.mockReset().mockImplementation(async () => createTestTexture(2, 2));
});
afterEach(async () => {
	for (const store of stores.splice(0)) await Effect.runPromise(store.closeFx);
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
				return consumeFx("shared");
			}),
	};
	const store = Effect.runSync(
		createTextureStoreFx(16).pipe(Effect.provideService(ExecutionHost, selected)),
	);
	stores.push(store);
	const material = createTestArtworkMaterial(source),
		first = store.acquireMaterialFn(material),
		second = store.acquireMaterialFn(material);
	const texture = await Effect.runPromise(
		first.textureFx.pipe(Effect.provideService(ExecutionHost, {})),
	);
	expect(await Effect.runPromise(second.textureFx)).toBe(texture);
	expect(assets.load).toHaveBeenCalledOnce();
	expect(observed).toEqual([
		selected,
	]);
	first.releaseFn();
	expect(isTestTextureDisposed(texture)).toBe(false);
	second.releaseFn();
	await Effect.runPromise(store.closeFx);
	expect(isTestTextureDisposed(texture)).toBe(true);
});
it("counts flat f16 texture bytes in the decoded idle budget", async () => {
	const store = Effect.runSync(createTextureStoreFx(32));
	stores.push(store);
	const first = store.acquireMaterialFn(createTestArtworkMaterial("a")),
		a = await Effect.runPromise(first.textureFx);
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
		...createTestArtworkMaterial("b"),
		definition: {
			...createTestArtworkMaterial("b").definition,
			baked: {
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
	expect(halo?.type).toBe(HalfFloatType);
	second.releaseFn();
	await vi.waitFor(() => expect(isTestTextureDisposed(a)).toBe(true));
	expect(isTestTextureDisposed(b)).toBe(false);
	await Effect.runPromise(store.closeFx);
	expect(isTestTextureDisposed(b)).toBe(true);
});
