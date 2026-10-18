// @vitest-environment jsdom

import { Context, Effect, Option } from "effect";
import { Texture, TextureSource } from "pixi.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

const createTexture = (pixelWidth: number, pixelHeight: number, resolution = 1) =>
	new Texture({
		source: new TextureSource({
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
}));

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
			createTextureStoreFx(16).pipe(Effect.provideService(ExecutionHost, selectedHost)),
		);
		const first = store.acquireFn(source);
		const second = store.acquireFn(source);

		await expect(
			Effect.runPromise(first.textureFx.pipe(Effect.provideService(ExecutionHost, {}))),
		).resolves.toBe(texture);
		await expect(Effect.runPromise(second.textureFx)).resolves.toBe(texture);
		expect(load).toHaveBeenCalledOnce();
		first.releaseFn();
		expect(unload).not.toHaveBeenCalled();
		second.releaseFn();
		expect(unload).not.toHaveBeenCalled();

		await Effect.runPromise(store.closeFx);
		expect(unload).toHaveBeenCalledWith("resource:a");
		expect(observedHosts).toHaveLength(1);
		expect(observedHosts[0]).toBe(selectedHost);
	});

	it("evicts least-recently-used idle textures by decoded byte estimate", async () => {
		const textures = new Map([
			[
				"resource:a",
				createTexture(2, 2),
			],
			[
				"resource:b",
				createTexture(2, 2),
			],
		]);
		assets.load.mockImplementation(async (source) => {
			const texture = textures.get(readUrlFn(source));
			if (texture === undefined) throw new Error("Missing test texture.");
			return texture;
		});
		const unload = assets.unload.mockResolvedValue(undefined);
		const store = Effect.runSync(createTextureStoreFx(16));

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

	it("unloads an oversized texture after its final lease", async () => {
		assets.load.mockResolvedValue(createTexture(4, 4, 2));
		const unload = assets.unload.mockResolvedValue(undefined);
		const store = Effect.runSync(createTextureStoreFx(16));
		const lease = store.acquireFn("resource:large");

		await Effect.runPromise(lease.textureFx);
		lease.releaseFn();

		await vi.waitFor(() => expect(unload).toHaveBeenCalledWith("resource:large"));
		await Effect.runPromise(store.closeFx);
	});

	it("unloads a late completion and serializes reacquisition behind it", async () => {
		let resolveFirstFn: ((texture: Texture) => void) | undefined;
		const firstTexture = createTexture(2, 2);
		const secondTexture = createTexture(2, 2);
		const load = assets.load.mockImplementation(
			() =>
				new Promise<Texture>((resolve) => {
					if (resolveFirstFn === undefined) {
						resolveFirstFn = resolve;
						return;
					}
					resolve(secondTexture);
				}),
		);
		const unload = assets.unload.mockResolvedValue(undefined);
		const store = Effect.runSync(createTextureStoreFx(16));
		const abandoned = store.acquireFn("resource:a");
		abandoned.releaseFn();
		const replacement = store.acquireFn("resource:a");

		await vi.waitFor(() => expect(resolveFirstFn).toBeDefined());
		expect(load).toHaveBeenCalledOnce();
		resolveFirstFn?.(firstTexture);
		await vi.waitFor(() => expect(unload).toHaveBeenCalledWith("resource:a"));
		await expect(Effect.runPromise(replacement.textureFx)).resolves.toBe(secondTexture);
		expect(load).toHaveBeenCalledTimes(2);

		replacement.releaseFn();
		await Effect.runPromise(store.closeFx);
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
		store.acquireFn("resource:pending");
		const close = Effect.runPromise(store.closeFx);

		expect(() => store.acquireFn("resource:late")).toThrow("Pixi texture store is closed.");
		await vi.waitFor(() => expect(resolveFn).toBeDefined());
		resolveFn?.(createTexture(2, 2));
		await close;
		expect(unload).toHaveBeenCalledWith("resource:pending");
	});
});
