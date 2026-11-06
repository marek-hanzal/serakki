// @vitest-environment jsdom
import { Context, Effect, Option } from "effect";
import { HalfFloatType } from "three/webgpu";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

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
	const material = createTestArtworkMaterial(source),
		first = store.acquireMaterialFn(material),
		second = store.acquireMaterialFn(material);
	const texture = await Effect.runPromise(
		first.textureFx.pipe(Effect.provideService(ExecutionHost, {})),
	);
	expect(await Effect.runPromise(second.textureFx)).toBe(texture);
	expect(decode).toHaveBeenCalledOnce();
	const dispose = vi.spyOn(texture, "dispose");
	expect(observed).toEqual([
		selected,
	]);
	first.releaseFn();
	expect(dispose).not.toHaveBeenCalled();
	second.releaseFn();
	await Effect.runPromise(store.closeFx);
	expect(dispose).toHaveBeenCalledOnce();
});
it("counts flat f16 texture bytes in the decoded idle budget", async () => {
	const store = Effect.runSync(createTextureStoreFx(32));
	stores.push(store);
	const first = store.acquireMaterialFn(
			createTestArtworkMaterial("data:application/octet-stream,a"),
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
		...createTestArtworkMaterial("data:application/octet-stream,b"),
		definition: {
			...createTestArtworkMaterial("data:application/octet-stream,b").definition,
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
	const disposeB = vi.spyOn(b, "dispose");
	expect(halo?.type).toBe(HalfFloatType);
	second.releaseFn();
	await vi.waitFor(() => expect(disposeA).toHaveBeenCalledOnce());
	expect(disposeB).not.toHaveBeenCalled();
	await Effect.runPromise(store.closeFx);
	expect(disposeB).toHaveBeenCalledOnce();
});
