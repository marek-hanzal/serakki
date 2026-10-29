// @vitest-environment jsdom

import { Effect } from "effect";
import { Assets, Texture, TextureSource } from "pixi.js";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";

const url = "serakki://app/studio/resource?projectId=p&resourceUid=r&version=v";
const stores: TextureStore[] = [];
let originalParsers: typeof Assets.loader.parsers;
let loadTextureFn: () => Promise<Texture>;
let loadCount = 0;
let shadowBakeCount = 0;

vi.mock("~/tile-rendering/fx/createArtworkShadowTextureFx", () => ({
	createArtworkShadowTextureFx: () =>
		Effect.sync(() => {
			shadowBakeCount += 1;
			return {
				shadow: createTextureFn(),
				occlusion: createTextureFn(),
			};
		}),
}));

const createTextureFn = () =>
	new Texture({
		source: new TextureSource({
			width: 4,
			height: 4,
		}),
	});
const createStoreFn = (idleBudgetBytes?: number) => {
	const store = Effect.runSync(createTextureStoreFx(idleBudgetBytes));
	stores.push(store);
	return store;
};

beforeAll(async () => {
	await Assets.init({
		skipDetections: true,
	});
});

beforeEach(() => {
	originalParsers = [
		...Assets.loader.parsers,
	];
	loadCount = 0;
	shadowBakeCount = 0;
	loadTextureFn = async () => createTextureFn();
	// Keep Pixi's real global cache and unload path; only replace image decoding.
	Assets.loader.parsers.splice(0, Assets.loader.parsers.length, {
		id: "texture",
		load: async () => {
			loadCount += 1;
			return loadTextureFn();
		},
		unload: async (texture: Texture) => texture.destroy(true),
	});
});

afterEach(async () => {
	for (const store of stores.splice(0)) await Effect.runPromise(store.closeFx);
	Assets.loader.parsers.splice(0, Assets.loader.parsers.length, ...originalParsers);
});

describe("TextureStore / overlapping route generations", () => {
	it("keeps another route's active texture alive when the previous store closes", async () => {
		const previous = createStoreFn();
		const current = createStoreFn();
		const previousLease = previous.acquireFn(url, {
			shadow: true,
		});
		const previousTexture = await Effect.runPromise(previousLease.textureFx);
		const currentLease = current.acquireFn(url, {
			shadow: true,
		});
		const currentTexture = await Effect.runPromise(currentLease.textureFx);
		const previousShadow = await Effect.runPromise(previousLease.shadowTextureFx);
		const currentShadow = await Effect.runPromise(currentLease.shadowTextureFx);
		const previousOcclusion = await Effect.runPromise(previousLease.occlusionTextureFx);
		const currentOcclusion = await Effect.runPromise(currentLease.occlusionTextureFx);

		await Effect.runPromise(previous.closeFx);

		expect(currentTexture).toBe(previousTexture);
		expect(currentTexture.destroyed).toBe(false);
		expect(loadCount).toBe(1);
		expect(currentShadow).toBe(previousShadow);
		expect(currentShadow.destroyed).toBe(false);
		expect(currentOcclusion).toBe(previousOcclusion);
		expect(currentOcclusion.destroyed).toBe(false);
		expect(shadowBakeCount).toBe(1);
		currentLease.releaseFn();
		await Effect.runPromise(current.closeFx);
		expect(currentTexture.destroyed).toBe(true);
		expect(currentShadow.destroyed).toBe(true);
		expect(currentOcclusion.destroyed).toBe(true);

		const idle = createStoreFn(64);
		const plainLease = idle.acquireFn(url);
		const idleTexture = await Effect.runPromise(plainLease.textureFx);
		plainLease.releaseFn();
		const shadowOwner = createStoreFn();
		const shadowLease = shadowOwner.acquireFn(url, {
			shadow: true,
		});
		const shadow = await Effect.runPromise(shadowLease.shadowTextureFx);
		expect(idleTexture.destroyed).toBe(false);
		await Effect.runPromise(shadowOwner.closeFx);
		// The completed bake grew the older idle pin over its budget; only the active owner kept it alive.
		expect(idleTexture.destroyed).toBe(true);
		expect(shadow.destroyed).toBe(true);
	});

	it("keeps a shared pending load pinned after another route releases and closes", async () => {
		let resolveLoadFn: (texture: Texture) => void = () => {};
		const pendingTexture = new Promise<Texture>((resolve) => {
			resolveLoadFn = resolve;
		});
		const loadStarted = new Promise<void>((resolve) => {
			loadTextureFn = () => {
				resolve();
				return pendingTexture;
			};
		});
		const previous = createStoreFn(0);
		const current = createStoreFn(0);
		const previousLease = previous.acquireFn(url);
		const previousLoad = Effect.runPromise(previousLease.textureFx);
		const currentLease = current.acquireFn(url);
		const currentLoad = Effect.runPromise(currentLease.textureFx);

		await loadStarted;
		previousLease.releaseFn();
		await Effect.runPromise(previous.closeFx);
		const texture = createTextureFn();
		resolveLoadFn(texture);

		expect(await previousLoad).toBe(texture);
		expect(await currentLoad).toBe(texture);
		expect(texture.destroyed).toBe(false);
		expect(loadCount).toBe(1);

		currentLease.releaseFn();
		await Effect.runPromise(current.closeFx);
		expect(texture.destroyed).toBe(true);
	});

	it("waits for the old pending unload before a reopened route loads the same URL", async () => {
		let resolveLoadFn: (texture: Texture) => void = () => {};
		const pendingTexture = new Promise<Texture>((resolve) => {
			resolveLoadFn = resolve;
		});
		loadTextureFn = () => pendingTexture;
		const previous = createStoreFn();
		const oldLease = previous.acquireFn(url);
		const oldLoad = Effect.runPromise(oldLease.textureFx);
		const closing = Effect.runPromise(previous.closeFx);
		const current = createStoreFn();
		const currentLease = current.acquireFn(url);
		const currentLoad = Effect.runPromise(currentLease.textureFx);
		// Let both routes attempt admission while the first decoder remains pending.
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		const oldTexture = createTextureFn();
		loadTextureFn = async () => createTextureFn();
		resolveLoadFn(oldTexture);
		await oldLoad;
		await closing;
		const currentTexture = await currentLoad;

		expect(currentTexture.destroyed).toBe(false);
		expect(oldTexture.destroyed).toBe(true);
		expect(currentTexture).not.toBe(oldTexture);
		expect(loadCount).toBe(2);
		currentLease.releaseFn();
	});
});
