// @vitest-environment jsdom

import { Context, Effect, Option } from "effect";
import { HalfFloatType, type Texture } from "three/webgpu";
import {
	createTestTexture,
	createTestShadowMask,
	isTestTextureDisposed,
} from "~test/tile-rendering/support/createTestTexture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { createArtworkShadowTextureFx } from "~/tile-rendering/fx/createArtworkShadowTextureFx";
import type { ArtworkBounds } from "~/tile-rendering/type/ArtworkBounds";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";

const createTexture = (
	pixelWidth: number,
	pixelHeight: number,
	_resolution = 1,
	format: "rgba8unorm" | "rgba16float" = "rgba8unorm",
) => {
	const texture = createTestTexture(pixelWidth, pixelHeight);
	if (format === "rgba16float") texture.type = HalfFloatType;
	return texture;
};
const readUrlFn = (source: string) => source;

const assets = vi.hoisted(() => ({
	load: vi.fn<(source: string) => Promise<Texture>>(),
	unload: vi.fn<(source: string) => Promise<void>>(),
	bakeShadow:
		vi.fn<
			(texture: Texture) => Effect.Effect<createArtworkShadowTextureFx.Textures, unknown>
		>(),
	readBounds: vi.fn<(texture: Texture) => Effect.Effect<ArtworkBounds, unknown>>(),
}));

vi.mock("~/tile-rendering/fx/readArtworkBoundsFx", () => ({
	readArtworkBoundsFx: assets.readBounds,
}));

vi.mock("~/tile-rendering/fx/createArtworkShadowTextureFx", () => ({
	createArtworkShadowTextureFx: assets.bakeShadow,
}));

beforeEach(() => {
	assets.readBounds.mockReturnValue(
		Effect.succeed({
			left: 0,
			top: 0,
			right: 1,
			bottom: 1,
		}),
	);
	assets.bakeShadow.mockImplementation(() =>
		Effect.succeed({
			shadow: createTestShadowMask(createTexture(2, 2)),
			occlusion: createTestShadowMask(createTexture(2, 2)),
		}),
	);
});

vi.mock("three/webgpu", async (importOriginal) => {
	const original = await importOriginal<typeof import("three/webgpu")>();
	return {
		...original,
		TextureLoader: class {
			async loadAsync(url: string) {
				const texture = await assets.load(url);
				texture.addEventListener("dispose", () => {
					void assets.unload(url);
				});
				return texture;
			}
		},
	};
});

afterEach(() => {
	assets.load.mockReset();
	assets.unload.mockReset();
	assets.bakeShadow.mockReset();
	assets.readBounds.mockReset();
});

describe("TextureStore", () => {
	it("shares one load in its acquisition Context while independent leases keep the texture pinned", async () => {
		const texture = createTexture(2, 2);
		const load = assets.load.mockResolvedValue(texture);
		const unload = assets.unload.mockResolvedValue(undefined);
		const ExecutionHost = Context.Service<object>("TextureStore.test.host");
		const selectedHost = {};
		const observedHosts: Array<object | undefined> = [];
		const source: MediaUrl = {
			key: "resource:a",
			useFx: (consumeFx) =>
				Effect.contextWith((context: Context.Context<never>) => {
					observedHosts.push(
						Option.getOrUndefined(Context.getOption(context, ExecutionHost)),
					);
					return consumeFx("resource:a");
				}),
		};
		const store = Effect.runSync(
			createTextureStoreFx(48).pipe(Effect.provideService(ExecutionHost, selectedHost)),
		);
		const first = store.acquireFn(source, {
			shadow: true,
		});
		const second = store.acquireFn(source, {
			shadow: true,
		});

		await expect(
			Effect.runPromise(first.textureFx.pipe(Effect.provideService(ExecutionHost, {}))),
		).resolves.toBe(texture);
		await expect(Effect.runPromise(second.textureFx)).resolves.toBe(texture);
		const shadow = await Effect.runPromise(first.shadowTextureFx);
		expect(await Effect.runPromise(second.shadowTextureFx)).toBe(shadow);
		expect(assets.bakeShadow).toHaveBeenCalledExactlyOnceWith(texture);
		expect(load).toHaveBeenCalledOnce();
		first.releaseFn();
		expect(unload).not.toHaveBeenCalled();
		second.releaseFn();
		expect(unload).not.toHaveBeenCalled();

		await Effect.runPromise(store.closeFx);
		expect(unload).toHaveBeenCalledWith("resource:a");
		expect(observedHosts).toHaveLength(1);
		expect(observedHosts[0]).toBe(selectedHost);
		expect(isTestTextureDisposed(shadow!.texture)).toBe(true);
	});

	it("evicts least-recently-used idle RGBA8 and half-float textures by decoded byte estimate", async () => {
		const textures = new Map([
			[
				"resource:a",
				createTexture(2, 2),
			],
			[
				"resource:b",
				createTexture(2, 2, 1, "rgba16float"),
			],
		]);
		assets.load.mockImplementation(async (source) => {
			const texture = textures.get(readUrlFn(source));
			if (texture === undefined) throw new Error("Missing test texture.");
			return texture;
		});
		const unload = assets.unload.mockResolvedValue(undefined);
		const store = Effect.runSync(createTextureStoreFx(32));

		const first = store.acquireFn("resource:a");
		await Effect.runPromise(first.textureFx);
		first.releaseFn();
		const second = store.acquireFn("resource:b");
		await Effect.runPromise(second.textureFx);
		second.releaseFn();

		await vi.waitFor(() => expect(unload).toHaveBeenCalledWith("resource:a"));
		expect(unload).not.toHaveBeenCalledWith("resource:b");
		await Effect.runPromise(store.closeFx);
	});

	it("counts both derived masks in its decoded idle budget after the final lease", async () => {
		assets.load.mockResolvedValue(createTexture(4, 4, 2));
		const unload = assets.unload.mockResolvedValue(undefined);
		const store = Effect.runSync(createTextureStoreFx(80));
		const lease = store.acquireFn("resource:large", {
			shadow: true,
		});

		await Effect.runPromise(lease.textureFx);
		const shadow = await Effect.runPromise(lease.shadowTextureFx);
		const occlusion = await Effect.runPromise(lease.occlusionTextureFx);
		lease.releaseFn();

		await vi.waitFor(() => expect(unload).toHaveBeenCalledWith("resource:large"));
		await Effect.runPromise(store.closeFx);
		expect(isTestTextureDisposed(shadow!.texture)).toBe(true);
		expect(isTestTextureDisposed(occlusion!.texture)).toBe(true);
	});

	it("closes admission and clears pending loads after they settle", async () => {
		let resolveFn: ((texture: Texture) => void) | undefined;
		assets.load.mockImplementation(
			() =>
				new Promise<Texture>((resolve) => {
					resolveFn = resolve;
				}),
		);
		const unload = assets.unload.mockResolvedValue(undefined);
		const store = Effect.runSync(createTextureStoreFx(16));
		let resolveBoundsFn: ((bounds: ArtworkBounds) => void) | undefined;
		assets.readBounds.mockImplementation(() =>
			Effect.promise(
				() =>
					new Promise<ArtworkBounds>((resolve) => {
						resolveBoundsFn = resolve;
					}),
			),
		);
		let resolveShadowFn: (shadow: Texture) => void = () => {};
		assets.bakeShadow.mockImplementation(() =>
			Effect.promise(
				() =>
					new Promise<Texture>((resolve) => {
						resolveShadowFn = resolve;
					}),
			).pipe(
				Effect.map((shadow) => ({
					shadow: createTestShadowMask(shadow),
					occlusion: createTestShadowMask(createTexture(2, 2)),
				})),
			),
		);
		const lease = store.acquireMaterialFn(createTestArtworkMaterial("resource:pending"), {
			shadow: true,
		});
		lease.releaseFn();
		const close = Effect.runPromise(store.closeFx);

		expect(() => store.acquireFn("resource:late")).toThrow();
		await vi.waitFor(() => expect(resolveFn).toBeDefined());
		resolveFn?.(createTexture(2, 2));
		await vi.waitFor(() => expect(assets.bakeShadow).toHaveBeenCalledOnce());
		expect(unload).not.toHaveBeenCalled();
		const shadow = createTexture(2, 2);
		resolveShadowFn(shadow);
		await vi.waitFor(() => expect(resolveBoundsFn).toBeDefined());
		expect(unload).not.toHaveBeenCalled();
		resolveBoundsFn?.({
			left: 0,
			top: 0,
			right: 1,
			bottom: 1,
		});
		await close;
		expect(isTestTextureDisposed(shadow)).toBe(true);
		expect(unload).toHaveBeenCalledWith("resource:pending");
	});

	it("unloads its source even when derived shadow destruction fails", async () => {
		assets.load.mockResolvedValue(createTexture(2, 2));
		const unload = assets.unload.mockResolvedValue(undefined);
		const shadow = createTexture(2, 2);
		const occlusion = createTexture(2, 2);
		assets.bakeShadow.mockReturnValue(
			Effect.succeed({
				shadow: createTestShadowMask(shadow),
				occlusion: createTestShadowMask(occlusion),
			}),
		);
		const store = Effect.runSync(createTextureStoreFx());
		const lease = store.acquireFn("resource:cleanup", {
			shadow: true,
		});
		await Effect.runPromise(lease.shadowTextureFx);
		vi.spyOn(shadow, "dispose").mockImplementationOnce(() => {
			throw new Error("shadow destruction failed");
		});
		await expect(Effect.runPromise(store.closeFx)).rejects.toThrow("shadow destruction failed");
		expect(isTestTextureDisposed(occlusion)).toBe(true);
		expect(unload).toHaveBeenCalledWith("resource:cleanup");
		shadow.dispose();
	});
});
