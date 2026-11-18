// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit } from "effect";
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

it("bounds fetch and decode across stores and retires a queued fetch without opening it", async () => {
	const first = storeFn(),
		second = storeFn();
	const decodeGate = Deferred.makeUnsafe<void>();
	decode.mockImplementation(() => Effect.runPromise(Deferred.await(decodeGate)).then(bitmapFn));
	const queued = {
		first: createTestArtworkMaterial({
			materialUid: 301,
			artworkUid: 302,
			albedo: "queued:1",
		}),
		second: createTestArtworkMaterial({
			materialUid: 303,
			artworkUid: 304,
			albedo: "queued:2",
		}),
		third: createTestArtworkMaterial({
			materialUid: 305,
			artworkUid: 306,
			albedo: "queued:3",
		}),
		fourth: createTestArtworkMaterial({
			materialUid: 307,
			artworkUid: 308,
			albedo: "queued:4",
		}),
		canceled: createTestArtworkMaterial({
			materialUid: 309,
			artworkUid: 310,
			albedo: "queued:5",
		}),
		waiting: createTestArtworkMaterial({
			materialUid: 311,
			artworkUid: 312,
			albedo: "queued:6",
		}),
	};
	const admitted = [
		first.acquireMaterialFn(queued.first),
		second.acquireMaterialFn(queued.second),
		first.acquireMaterialFn(queued.third),
		second.acquireMaterialFn(queued.fourth),
	];
	const canceled = first.acquireMaterialFn(queued.canceled);
	const waiting = second.acquireMaterialFn(queued.waiting);
	try {
		await vi.waitFor(() => expect(decode).toHaveBeenCalledTimes(4));
		expect(download).toHaveBeenCalledTimes(4);
		expect(first.readMemoryFn().pendingTextureLoads).toBe(3);
		expect(second.readMemoryFn().pendingTextureLoads).toBe(3);
		canceled.releaseFn();
	} finally {
		Effect.runSync(Deferred.succeed(decodeGate, undefined));
	}
	await Effect.runPromise(
		Effect.all(
			[
				...admitted,
				waiting,
			].map((lease) => lease.textureFx),
		),
	);
	expect(download.mock.calls.map(([source]) => source)).toEqual([
		"queued:1",
		"queued:2",
		"queued:3",
		"queued:4",
		"queued:6",
	]);
	expect(second.readMemoryFn()).toMatchObject({
		activeDecodedTextures: 3,
		activeDecodedTextureBytes: 48,
		pendingTextureLoads: 0,
	});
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
it("preserves a transport cleanup defect while degrading an ordinary missing prepared effect", async () => {
	const missing = storeFn();
	download.mockImplementation((source) =>
		source === haloSource || source === maskSource
			? Effect.fail(new Error("Missing optional prepared effect"))
			: readBytesFx(source),
	);
	const fallback = missing.acquireMaterialFn(litFn(), {
		shadow: true,
	});
	expect(await Effect.runPromise(fallback.bloomTextureFx!)).toBeUndefined();
	expect(await Effect.runPromise(fallback.maskTextureFx)).toBeUndefined();
	expect(await Effect.runPromise(fallback.textureFx)).toBeDefined();
	await Effect.runPromise(missing.closeFx);
	const defect = new Error("Transport cleanup defect");
	download.mockImplementation((source) =>
		source === maskSource
			? Effect.fail(new Error("Fetch failed")).pipe(Effect.ensuring(Effect.die(defect)))
			: readBytesFx(source),
	);
	const broken = storeFn(),
		lease = broken.acquireMaterialFn(litFn(), {
			shadow: true,
		});
	const result = await Effect.runPromiseExit(lease.maskTextureFx);
	expect(Exit.isFailure(result)).toBe(true);
	const close = await Effect.runPromiseExit(broken.closeFx);
	if (Exit.isSuccess(close)) throw Error("Cleanup Cause was lost");
	expect(
		close.cause.reasons.some((reason) => Cause.isDieReason(reason) && reason.defect === defect),
	).toBe(true);
});

it("preserves a media retirement defect without decoding an unadmitted image", async () => {
	const defect = new Error("Media retirement failed");
	const source: MediaUrl = {
		key: "retirement-failure",
		useFx: (consumeFx) => consumeFx("image").pipe(Effect.ensuring(Effect.die(defect))),
	};
	const store = storeFn(),
		lease = store.acquireMaterialFn(
			createTestArtworkMaterial({
				materialUid: MaterialUids.sourceMaterial,
				artworkUid: MaterialUids.sourceArtwork,
				albedo: source,
			}),
		);
	const result = await Effect.runPromiseExit(lease.textureFx);
	expect(Exit.isFailure(result)).toBe(true);
	const closed = await Effect.runPromiseExit(store.closeFx);
	if (Exit.isSuccess(closed)) throw Error("Lost retirement failure");
	expect(
		closed.cause.reasons.some(
			(reason) => Cause.isDieReason(reason) && reason.defect === defect,
		),
	).toBe(true);
	expect(decode).not.toHaveBeenCalled();
});
