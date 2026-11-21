// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
const MaterialUids = {
	baseMaterial: 301,
	baseArtwork: 302,

	sourceMaterial: 305,
	sourceArtwork: 306,
};

const decode = vi.fn<() => Promise<ImageBitmap>>();
const bitmapFn = () =>
	({
		width: 2,
		height: 2,
		close: vi.fn(),
	}) satisfies ImageBitmap;
const haloSource = "lamp.material.bloom.f16";
const maskSource = "lamp.material.mask.avif";
const readBytesFx = (source: MediaUrl) =>
	useMediaUrlFx(source, () => Effect.succeed(new Uint8Array(8)));
const download = vi.hoisted(() =>
	vi.fn<(source: MediaUrl) => Effect.Effect<Uint8Array, unknown>>(),
);
vi.mock("~/resource-delivery/fx/readMediaBytesFx", () => ({
	readMediaBytesFx: (source: MediaUrl) => download(source),
}));
const stores: TextureStore[] = [];
const storeFn = () => {
	const store = Effect.runSync(createTextureStoreFx(0));
	stores.push(store);
	return store;
};
const litFn = (): ArtworkMaterial => ({
	...createTestArtworkMaterial({
		materialUid: MaterialUids.baseMaterial,
		artworkUid: MaterialUids.baseArtwork,
		albedo: "base",
	}),
	definition: {
		...createTestArtworkMaterial({
			materialUid: MaterialUids.baseMaterial,
			artworkUid: MaterialUids.baseArtwork,
			albedo: "base",
		}).definition,
		baked: {
			resources: {
				mask: 701,
				bloom: 702,
			},
			alphaBounds: {
				left: 0.2,
				top: 0.1,
				right: 0.8,
				bottom: 0.9,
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
				radius: 0.2,
				intensity: 1,
			},
		},
	},
	bloom: haloSource,
	mask: maskSource,
});
beforeEach(() => {
	vi.stubGlobal(
		"createImageBitmap",
		decode.mockReset().mockImplementation(async () => bitmapFn()),
	);
	download.mockReset().mockImplementation(readBytesFx);
});
afterEach(async () => {
	for (const store of stores.splice(0)) await Effect.runPromiseExit(store.closeFx);
	vi.unstubAllGlobals();
});

it("shares a pending mask decode across stores and closes the bitmap after its final owner retires", async () => {
	const pending = Deferred.makeUnsafe<ImageBitmap>();
	decode
		.mockImplementationOnce(async () => bitmapFn())
		.mockImplementation(() => Effect.runPromise(Deferred.await(pending)));
	const first = storeFn(),
		second = storeFn();
	const material = litFn();
	first.acquireMaterialFn(material, {
		shadow: true,
	});
	second.acquireMaterialFn(material, {
		shadow: true,
	});
	await vi.waitFor(() => expect(decode).toHaveBeenCalledTimes(2));
	expect(download.mock.calls.filter(([source]) => source === maskSource)).toHaveLength(1);
	await Effect.runPromise(first.closeFx);

	let closed = false;
	const closing = Effect.runPromise(second.closeFx).then(() => {
		closed = true;
	});
	await Effect.runPromise(Effect.yieldNow);
	expect(closed).toBe(false);
	const bitmap = bitmapFn();
	Effect.runSync(Deferred.succeed(pending, bitmap));
	await closing;
	expect(bitmap.close).toHaveBeenCalledOnce();
});
it("aborts the final flat f16 transport pin and joins its finalizer before close", async () => {
	const entered = Deferred.makeUnsafe<void>(),
		retiring = Deferred.makeUnsafe<void>(),
		finish = Deferred.makeUnsafe<void>();
	download.mockImplementation((source) =>
		source === haloSource
			? Deferred.succeed(entered, undefined).pipe(
					Effect.andThen(Effect.never),
					Effect.ensuring(
						Deferred.succeed(retiring, undefined).pipe(
							Effect.andThen(Deferred.await(finish)),
						),
					),
				)
			: readBytesFx(source),
	);
	const first = storeFn(),
		second = storeFn();
	first.acquireMaterialFn(litFn());
	second.acquireMaterialFn(litFn());
	await Effect.runPromise(Deferred.await(entered));
	await Effect.runPromise(first.closeFx);
	let stopped = false;
	const closing = Effect.runPromise(second.closeFx).then(() => {
		stopped = true;
	});
	await Effect.runPromise(Deferred.await(retiring));
	expect(stopped).toBe(false);
	Effect.runSync(Deferred.succeed(finish, undefined));
	await closing;
	expect(stopped).toBe(true);
});
