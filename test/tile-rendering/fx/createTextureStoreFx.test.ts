// @vitest-environment jsdom

import { Context, Effect, Option } from "effect";
import { Texture, TextureSource } from "pixi.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { createArtworkShadowTextureFx } from "~/tile-rendering/fx/createArtworkShadowTextureFx";

const createTexture = (
	pixelWidth: number,
	pixelHeight: number,
	resolution = 1,
	format: "rgba8unorm" | "rgba16float" = "rgba8unorm",
) =>
	new Texture({
		source: new TextureSource({
			format,
			height: pixelHeight / resolution,
			resolution,
			width: pixelWidth / resolution,
		}),
	});

const readUrlFn = (source: unknown) => {
	if (
		typeof source !== "object" ||
		source === null ||
		!("src" in source) ||
		typeof source.src !== "string"
	)
		throw new Error("Expected an asset URL.");
	return source.src;
};

const assets = vi.hoisted(() => ({
	load: vi.fn<(source: string) => Promise<Texture>>(),
	unload: vi.fn<(source: string) => Promise<void>>(),
	bakeShadow:
		vi.fn<
			(texture: Texture) => Effect.Effect<createArtworkShadowTextureFx.Textures, unknown>
		>(),
}));

vi.mock("~/tile-rendering/fx/createArtworkShadowTextureFx", () => ({
	createArtworkShadowTextureFx: assets.bakeShadow,
}));

beforeEach(() => {
	assets.bakeShadow.mockImplementation(() =>
		Effect.succeed({
			shadow: createTexture(2, 2),
			occlusion: createTexture(2, 2),
		}),
	);
});

vi.mock("pixi.js", async (importOriginal) => {
	const original = await importOriginal<typeof import("pixi.js")>();
	return {
		...original,
		Assets: {
			load: assets.load,
			unload: assets.unload,
		},
	};
});

afterEach(() => {
	assets.load.mockReset();
	assets.unload.mockReset();
	assets.bakeShadow.mockReset();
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
		expect(shadow.destroyed).toBe(true);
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
		expect(shadow.destroyed).toBe(true);
		expect(occlusion.destroyed).toBe(true);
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
		let resolveShadowFn: (shadow: Texture) => void = () => {};
		assets.bakeShadow.mockImplementation(() =>
			Effect.promise(
				() =>
					new Promise<Texture>((resolve) => {
						resolveShadowFn = resolve;
					}),
			).pipe(
				Effect.map((shadow) => ({
					shadow,
					occlusion: createTexture(2, 2),
				})),
			),
		);
		const lease = store.acquireFn("resource:pending", {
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
		await close;
		expect(shadow.destroyed).toBe(true);
		expect(unload).toHaveBeenCalledWith("resource:pending");
	});

	it("unloads its source even when derived shadow destruction fails", async () => {
		assets.load.mockResolvedValue(createTexture(2, 2));
		const unload = assets.unload.mockResolvedValue(undefined);
		const shadow = createTexture(2, 2);
		const occlusion = createTexture(2, 2);
		assets.bakeShadow.mockReturnValue(
			Effect.succeed({
				shadow,
				occlusion,
			}),
		);
		const store = Effect.runSync(createTextureStoreFx());
		const lease = store.acquireFn("resource:cleanup", {
			shadow: true,
		});
		await Effect.runPromise(lease.shadowTextureFx);
		vi.spyOn(shadow, "destroy").mockImplementationOnce(() => {
			throw new Error("shadow destruction failed");
		});
		await expect(Effect.runPromise(store.closeFx)).rejects.toThrow("shadow destruction failed");
		expect(occlusion.destroyed).toBe(true);
		expect(unload).toHaveBeenCalledWith("resource:cleanup");
		shadow.destroy(true);
	});
});
