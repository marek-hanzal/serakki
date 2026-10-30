import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
// @vitest-environment jsdom

import { Effect } from "effect";
import { Assets, Texture, TextureSource } from "pixi.js";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";

const url = "serakki://app/studio/resource?projectId=p&resourceUid=r&version=v";
const stores: TextureStore[] = [];
let originalParsers: typeof Assets.loader.parsers;
let loadTextureFn: () => Promise<Texture>;
let loadCount = 0;
let shadowBakeCount = 0;
let surfaceBakeCount = 0;
let bloomBakeCount = 0;
let packSurfaceFxFn: () => Effect.Effect<Texture>;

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

vi.mock("~/tile-rendering/fx/createMaterialSurfaceTextureFx", () => ({
	createMaterialSurfaceTextureFx: () =>
		Effect.suspend(() => {
			surfaceBakeCount += 1;
			return packSurfaceFxFn();
		}),
}));

vi.mock("~/tile-rendering/fx/createMaterialBloomTextureFx", () => ({
	createMaterialBloomTextureFx: () =>
		Effect.sync(() => {
			bloomBakeCount += 1;
			return createTextureFn();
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
	surfaceBakeCount = 0;
	bloomBakeCount = 0;
	packSurfaceFxFn = () => Effect.sync(createTextureFn);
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
	it("shares albedo without mixing normal or packed maps of different materials", async () => {
		const makeMaterialFn = (id: string): ArtworkMaterial => ({
			...createTestArtworkMaterial(url),
			definition: {
				...createTestArtworkMaterial(url).definition,
				uid: id,
				normal: {
					artworkUid: `normal:${id}`,
					strength: 1,
					influence: 0.6,
				},
				roughness: {
					artworkUid: `roughness:${id}`,
					factor: 1,
				},
			},
			normal: `${url}-normal-${id}`,
			roughness: `${url}-roughness-${id}`,
		});
		const store = createStoreFn(0);
		const first = store.acquireMaterialFn(makeMaterialFn("a"));
		const second = store.acquireMaterialFn(makeMaterialFn("b"));
		const albedo = await Effect.runPromise(first.textureFx);
		const normalA = await Effect.runPromise(
			first.normalTextureFx ?? Effect.die("Missing normal A"),
		);
		const normalB = await Effect.runPromise(
			second.normalTextureFx ?? Effect.die("Missing normal B"),
		);
		const surfaceA = await Effect.runPromise(
			first.surfaceTextureFx ?? Effect.die("Missing surface A"),
		);
		const surfaceB = await Effect.runPromise(
			second.surfaceTextureFx ?? Effect.die("Missing surface B"),
		);
		expect(await Effect.runPromise(second.textureFx)).toBe(albedo);
		expect(normalA).not.toBe(normalB);
		expect(surfaceA).not.toBe(surfaceB);
		expect(loadCount).toBe(3);
		expect(surfaceBakeCount).toBe(2);
		first.releaseFn();
		await vi.waitFor(() => expect(surfaceA.destroyed).toBe(true));
		expect(normalA.destroyed).toBe(true);
		expect(albedo.destroyed).toBe(false);
		expect(normalB.destroyed).toBe(false);
		expect(surfaceB.destroyed).toBe(false);
		second.releaseFn();
		await Effect.runPromise(store.closeFx);
		expect(albedo.destroyed).toBe(true);
		expect(normalB.destroyed).toBe(true);
		expect(surfaceB.destroyed).toBe(true);
	});

	it("joins pending packed texture creation before releasing a closing store", async () => {
		let resolveSurfaceFn: (texture: Texture) => void = () => {};
		packSurfaceFxFn = () =>
			Effect.promise(
				() =>
					new Promise<Texture>((resolve) => {
						resolveSurfaceFn = resolve;
					}),
			);
		const base = createTestArtworkMaterial(url);
		const material: ArtworkMaterial = {
			...base,
			definition: {
				...base.definition,
				roughness: {
					artworkUid: "roughness",
					factor: 1,
				},
			},
			roughness: `${url}-roughness`,
		};
		const store = createStoreFn(0);
		const lease = store.acquireMaterialFn(material);
		await Effect.runPromise(lease.textureFx);
		await vi.waitFor(() => expect(surfaceBakeCount).toBe(1));
		lease.releaseFn();
		let closed = false;
		const closing = Effect.runPromise(store.closeFx).then(() => {
			closed = true;
		});
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(closed).toBe(false);
		const surface = createTextureFn();
		resolveSurfaceFn(surface);
		await closing;
		expect(surface.destroyed).toBe(true);
	});

	it("shares a complete mapped material across routes and retires its textures after the last lease", async () => {
		const emission = {
			artworkUid: "emissive",
			color: "#FFFFFF",
			intensity: 2,
			bloom: {
				intensity: 1,
				radius: 0.2,
			},
		};
		const material: ArtworkMaterial = {
			...createTestArtworkMaterial(url),
			definition: {
				...createTestArtworkMaterial(url).definition,
				emissive: emission,
				normal: {
					artworkUid: "normal",
					strength: 1,
					influence: 0.6,
				},
				roughness: {
					artworkUid: "roughness",
					factor: 1,
				},
			},
			emissive: `${url}-emissive`,
			normal: `${url}-normal`,
			roughness: `${url}-roughness`,
		};
		const previous = createStoreFn(0);
		const current = createStoreFn(0);
		const first = previous.acquireMaterialFn(material);
		const second = current.acquireMaterialFn({
			...material,
			definition: {
				...material.definition,
				emissive: {
					...emission,
					intensity: 8,
					bloom: {
						...emission.bloom,
						intensity: 3,
					},
				},
			},
		});
		const wider = current.acquireMaterialFn({
			...material,
			definition: {
				...material.definition,
				emissive: {
					...emission,
					bloom: {
						...emission.bloom,
						radius: 0.4,
					},
				},
			},
		});
		const albedo = await Effect.runPromise(first.textureFx);
		const normal = await Effect.runPromise(
			first.normalTextureFx ?? Effect.die("Missing normal"),
		);
		expect(await Effect.runPromise(second.textureFx)).toBe(albedo);
		expect(
			await Effect.runPromise(second.normalTextureFx ?? Effect.die("Missing normal")),
		).toBe(normal);
		const surface = await Effect.runPromise(
			first.surfaceTextureFx ?? Effect.die("Missing surface"),
		);
		expect(
			await Effect.runPromise(second.surfaceTextureFx ?? Effect.die("Missing surface")),
		).toBe(surface);
		const emissive = await Effect.runPromise(
			first.emissiveTextureFx ?? Effect.die("Missing emission"),
		);
		expect(
			await Effect.runPromise(second.emissiveTextureFx ?? Effect.die("Missing emission")),
		).toBe(emissive);
		const bloom = await Effect.runPromise(first.bloomTextureFx ?? Effect.die("Missing bloom"));
		expect(await Effect.runPromise(second.bloomTextureFx ?? Effect.die("Missing bloom"))).toBe(
			bloom,
		);
		const widerBloom = await Effect.runPromise(
			wider.bloomTextureFx ?? Effect.die("Missing wider bloom"),
		);
		expect(widerBloom).not.toBe(bloom);
		expect(bloomBakeCount).toBe(2);
		expect(surfaceBakeCount).toBe(1);
		expect(loadCount).toBe(3);
		first.releaseFn();
		await Effect.runPromise(previous.closeFx);
		expect(albedo.destroyed).toBe(false);
		expect(normal.destroyed).toBe(false);
		expect(surface.destroyed).toBe(false);
		expect(emissive.destroyed).toBe(false);
		expect(bloom.destroyed).toBe(false);
		expect(widerBloom.destroyed).toBe(false);
		second.releaseFn();
		second.releaseFn();
		wider.releaseFn();
		await Effect.runPromise(current.closeFx);
		expect(albedo.destroyed).toBe(true);
		expect(normal.destroyed).toBe(true);
		expect(surface.destroyed).toBe(true);
		expect(emissive.destroyed).toBe(true);
		expect(bloom.destroyed).toBe(true);
		expect(widerBloom.destroyed).toBe(true);
	});

	it("defers zero-strength emission maps and reuses them across disable/re-enable generations", async () => {
		const base = createTestArtworkMaterial(url);
		const emissive = {
			artworkUid: "emissive",
			color: "#FFFFFF",
			intensity: 0,
			bloom: {
				intensity: 0,
				radius: 0,
			},
		};
		const material: ArtworkMaterial = {
			...base,
			definition: {
				...base.definition,
				emissive,
			},
			emissive: `${url}-emissive`,
		};
		const store = createStoreFn();
		const off = store.acquireMaterialFn(material);
		const albedo = await Effect.runPromise(off.textureFx);
		expect(off.emissiveTextureFx).toBeUndefined();
		expect(off.bloomTextureFx).toBeUndefined();
		expect(loadCount).toBe(1);

		let resolveEmissionFn: (texture: Texture) => void = () => {};
		const pending = new Promise<Texture>((resolve) => {
			resolveEmissionFn = resolve;
		});
		loadTextureFn = () => pending;
		const positiveEmission = {
			...emissive,
			intensity: 2,
		};
		const positive: ArtworkMaterial = {
			...material,
			definition: {
				...material.definition,
				emissive: positiveEmission,
			},
		};
		const on = store.acquireMaterialFn(positive);
		const other = createStoreFn();
		const shared = other.acquireMaterialFn(positive);
		let ready = false;
		const loading = Effect.runPromise(
			on.emissiveTextureFx ?? Effect.die("Missing positive emission"),
		).then((texture) => {
			ready = true;
			return texture;
		});
		const emission = createTextureFn();
		try {
			await vi.waitFor(() => expect(loadCount).toBe(2));
			expect(ready).toBe(false);
		} finally {
			resolveEmissionFn(emission);
		}
		expect(await loading).toBe(emission);
		expect(
			await Effect.runPromise(
				shared.emissiveTextureFx ?? Effect.die("Missing shared emission"),
			),
		).toBe(emission);
		expect(await Effect.runPromise(on.textureFx)).toBe(albedo);

		const disabled = store.acquireMaterialFn(material);
		expect(disabled.emissiveTextureFx).toBeUndefined();
		on.releaseFn();
		shared.releaseFn();
		await Effect.runPromise(other.closeFx);
		expect(emission.destroyed).toBe(false);
		const reenabled = store.acquireMaterialFn(positive);
		expect(
			await Effect.runPromise(
				reenabled.emissiveTextureFx ?? Effect.die("Missing reenabled emission"),
			),
		).toBe(emission);
		const mapless = store.acquireMaterialFn({
			...positive,
			definition: {
				...positive.definition,
				emissive: {
					...positiveEmission,
					artworkUid: undefined,
				},
			},
			emissive: undefined,
		});
		expect(await Effect.runPromise(mapless.textureFx)).toBe(albedo);
		expect(mapless.emissiveTextureFx).toBeUndefined();
		expect(mapless.bloomTextureFx).toBeUndefined();
		expect(loadCount).toBe(2);
		expect(bloomBakeCount).toBe(0);
		for (const lease of [
			off,
			disabled,
			reenabled,
			mapless,
		])
			lease.releaseFn();
		await Effect.runPromise(store.closeFx);
		expect(albedo.destroyed).toBe(true);
		expect(emission.destroyed).toBe(true);
	});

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
