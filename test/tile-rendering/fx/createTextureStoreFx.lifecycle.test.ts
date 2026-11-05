// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit } from "effect";
import type { Texture } from "three/webgpu";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import {
	createTestTexture,
	isTestTextureDisposed,
} from "~test/tile-rendering/support/createTestTexture";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

const load = vi.hoisted(() => vi.fn<(url: string) => Promise<Texture>>());
const download = vi.hoisted(() =>
	vi.fn<(source: MediaUrl) => Effect.Effect<Uint8Array, unknown>>(),
);
vi.mock("three/webgpu", async (original) => ({
	...(await original<typeof import("three/webgpu")>()),
	TextureLoader: class {
		loadAsync(url: string) {
			return load(url);
		}
	},
}));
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
	...createTestArtworkMaterial("base"),
	definition: {
		...createTestArtworkMaterial("base").definition,
		baked: {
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
	bloom: "lamp.material.bloom.f16",
});
beforeEach(() => {
	load.mockReset().mockImplementation(async () => createTestTexture());
	download.mockReset().mockReturnValue(Effect.succeed(new Uint8Array(8)));
});
afterEach(async () => {
	for (const store of stores.splice(0)) await Effect.runPromiseExit(store.closeFx);
});

it("joins a pending image decode during close and shares active resources across stores", async () => {
	const pending = Deferred.makeUnsafe<Texture>();
	load.mockImplementation(() => Effect.runPromise(Deferred.await(pending)));
	const first = storeFn(),
		second = storeFn(),
		a = first.acquireMaterialFn(createTestArtworkMaterial("shared")),
		b = second.acquireMaterialFn(createTestArtworkMaterial("shared"));
	await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
	await Effect.runPromise(first.closeFx);
	const texture = createTestTexture();
	Effect.runSync(Deferred.succeed(pending, texture));
	expect(await Effect.runPromise(b.textureFx)).toBe(texture);
	expect(await Effect.runPromise(a.textureFx)).toBe(texture);
	expect(isTestTextureDisposed(texture)).toBe(false);
	b.releaseFn();
	await Effect.runPromise(second.closeFx);
	expect(isTestTextureDisposed(texture)).toBe(true);
});
it("aborts the final flat f16 transport pin and joins its finalizer before close", async () => {
	const entered = Deferred.makeUnsafe<void>(),
		retiring = Deferred.makeUnsafe<void>(),
		finish = Deferred.makeUnsafe<void>();
	download.mockReturnValue(
		Deferred.succeed(entered, undefined).pipe(
			Effect.andThen(Effect.never),
			Effect.ensuring(
				Deferred.succeed(retiring, undefined).pipe(Effect.andThen(Deferred.await(finish))),
			),
		),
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
	download.mockReturnValue(Effect.fail(new Error("Missing optional f16")));
	const fallback = missing.acquireMaterialFn(litFn());
	expect(await Effect.runPromise(fallback.bloomTextureFx!)).toBeUndefined();
	expect(await Effect.runPromise(fallback.textureFx)).toBeDefined();
	await Effect.runPromise(missing.closeFx);
	const defect = new Error("Transport cleanup defect");
	download.mockReturnValue(
		Effect.fail(new Error("Fetch failed")).pipe(Effect.ensuring(Effect.die(defect))),
	);
	const broken = storeFn(),
		lease = broken.acquireMaterialFn(litFn());
	const result = await Effect.runPromiseExit(lease.bloomTextureFx!);
	expect(Exit.isFailure(result)).toBe(true);
	const close = await Effect.runPromiseExit(broken.closeFx);
	if (Exit.isSuccess(close)) throw Error("Cleanup Cause was lost");
	expect(
		close.cause.reasons.some((reason) => Cause.isDieReason(reason) && reason.defect === defect),
	).toBe(true);
});

it("disposes a decoded image when retiring its media capability fails", async () => {
	const texture = createTestTexture(),
		dispose = vi.spyOn(texture, "dispose");
	load.mockResolvedValue(texture);
	const defect = new Error("Media retirement failed");
	const source: MediaUrl = {
		key: "retirement-failure",
		useFx: (consumeFx) => consumeFx("image").pipe(Effect.ensuring(Effect.die(defect))),
	};
	const store = storeFn(),
		lease = store.acquireMaterialFn(createTestArtworkMaterial(source));
	const result = await Effect.runPromiseExit(lease.textureFx);
	expect(Exit.isFailure(result)).toBe(true);
	const closed = await Effect.runPromiseExit(store.closeFx);
	if (Exit.isSuccess(closed)) throw Error("Lost retirement failure");
	expect(
		closed.cause.reasons.some(
			(reason) => Cause.isDieReason(reason) && reason.defect === defect,
		),
	).toBe(true);
	expect(dispose).toHaveBeenCalledOnce();
});
