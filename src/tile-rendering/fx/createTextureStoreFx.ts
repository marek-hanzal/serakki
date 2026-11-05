import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import { Effect } from "effect";
import {
	HalfFloatType,
	LinearFilter,
	NoColorSpace,
	SRGBColorSpace,
	TextureLoader,
	type Texture,
} from "three/webgpu";
import type { ArtworkShadowMask } from "~/tile-rendering/type/ArtworkShadowMask";
import { readTextureSizeFn } from "~/tile-rendering/fn/readTextureSizeFn";
import { createArtworkShadowTextureFx } from "~/tile-rendering/fx/createArtworkShadowTextureFx";
import { createMaterialSurfaceTextureFx } from "~/tile-rendering/fx/createMaterialSurfaceTextureFx";
import { createMaterialBloomTextureFx } from "~/tile-rendering/fx/createMaterialBloomTextureFx";
import { readArtworkBoundsFx } from "~/tile-rendering/fx/readArtworkBoundsFx";
import type { ArtworkBounds } from "~/tile-rendering/type/ArtworkBounds";

interface SharedTextureEntry {
	readonly load: Promise<Texture>;
	readonly key: string;
	readonly disposeFn: () => Promise<void>;
	readonly stores: Set<() => void>;
	boundsLoad?: Promise<ArtworkBounds>;
	bounds?: ArtworkBounds;
	shadowLoad?: Promise<createArtworkShadowTextureFx.Textures>;
	shadowTexture?: ArtworkShadowMask;
	occlusionTexture?: ArtworkShadowMask;
}

interface TextureEntry {
	readonly shared: SharedTextureEntry;
	readonly onShadowReadyFn: () => void;
	idleOrder: number;
	leases: number;
	texture: Texture | undefined;
}

// Shared pins outlive a canvas remount. An unload barrier prevents a late decode from
// publishing into a newer store entry for the same versioned resource.
const sharedEntries = new Map<string, SharedTextureEntry>();
const sharedUnloadsByKey = new Map<string, Promise<void>>();

const defaultIdleBudgetBytes = 64 * 1024 * 1024;

const estimateTextureBytesFn = (texture: Texture) => {
	const { width, height } = readTextureSizeFn(texture);
	return width * height * (texture.type === HalfFloatType ? 8 : 4);
};

/** Shares active Three textures and retains only a bounded decoded idle working set. */
export const createTextureStoreFx = Effect.fn("createTextureStoreFx")(
	(idleBudgetBytes = defaultIdleBudgetBytes) =>
		Effect.gen(function* (): Effect.fn.Return<TextureStore> {
			const runPromiseFn = Effect.runPromiseWith(yield* Effect.context<never>());
			const entries = new Map<string, TextureEntry>();
			const unloads = new Set<Promise<void>>();
			let closed = false;
			let idleClock = 0;
			let unloadFailure: unknown;

			const unloadFn = (entry: TextureEntry) => {
				const shared = entry.shared;
				if (entries.get(shared.key) !== entry) return;
				entries.delete(shared.key);
				shared.stores.delete(entry.onShadowReadyFn);
				if (shared.stores.size > 0) return;
				sharedEntries.delete(shared.key);
				const unload = shared.load.then(
					() =>
						runPromiseFn(
							Effect.gen(function* () {
								const boundsLoad = shared.boundsLoad;
								if (boundsLoad !== undefined)
									yield* Effect.tryPromise({
										try: () => boundsLoad,
										catch: (cause) => cause,
									}).pipe(Effect.catch(() => Effect.void));
								if (shared.shadowLoad === undefined) return;
								const masks = yield* Effect.tryPromise({
									try: () => shared.shadowLoad ?? Promise.resolve(undefined),
									catch: (cause) => cause,
								}).pipe(Effect.catch(() => Effect.succeed(undefined)));
								if (masks !== undefined)
									yield* Effect.sync(() => masks.shadow.texture.dispose()).pipe(
										Effect.ensuring(
											Effect.sync(() => masks.occlusion.texture.dispose()),
										),
									);
							}).pipe(Effect.ensuring(Effect.promise(shared.disposeFn))),
						),
					() => undefined,
				);
				unloads.add(unload);
				sharedUnloadsByKey.set(shared.key, unload);
				void unload
					.catch((cause) => {
						unloadFailure ??= cause;
					})
					.finally(() => {
						unloads.delete(unload);
						if (sharedUnloadsByKey.get(shared.key) === unload)
							sharedUnloadsByKey.delete(shared.key);
					});
			};

			const evictIdleFn = () => {
				const idle = Array.from(entries.values())
					.filter((entry) => entry.leases === 0 && entry.texture !== undefined)
					.map((entry) => ({
						entry,
						estimatedBytes:
							(entry.texture === undefined
								? 0
								: estimateTextureBytesFn(entry.texture)) +
							(entry.shared.shadowTexture === undefined
								? 0
								: estimateTextureBytesFn(entry.shared.shadowTexture.texture)) +
							(entry.shared.occlusionTexture === undefined
								? 0
								: estimateTextureBytesFn(entry.shared.occlusionTexture.texture)),
					}))
					.sort((left, right) => left.entry.idleOrder - right.entry.idleOrder);
				let idleBytes = idle.reduce((total, entry) => total + entry.estimatedBytes, 0);
				for (const { entry, estimatedBytes } of idle) {
					if (idleBytes <= idleBudgetBytes) break;
					idleBytes -= estimatedBytes;
					unloadFn(entry);
				}
			};

			const createEntryFn = (key: string, loadFn: () => SharedTextureEntry) => {
				let shared = sharedEntries.get(key);
				if (shared === undefined) {
					shared = loadFn();
					sharedEntries.set(key, shared);
				}

				const entry: TextureEntry = {
					idleOrder: 0,
					leases: 0,
					shared,
					texture: undefined,
					onShadowReadyFn: () => {
						if (entry.leases === 0) evictIdleFn();
					},
				};
				shared.stores.add(entry.onShadowReadyFn);
				void entry.shared.load
					.then((texture) => {
						entry.texture = texture;
					})
					.catch(() => {
						unloadFn(entry);
					});
				entries.set(key, entry);
				return entry;
			};

			const acquireEntryFn = (
				key: string,
				loadFn: () => SharedTextureEntry,
				options?: {
					readonly shadow?: boolean;
					readonly bounds?: boolean;
				},
			): TextureStore.Lease => {
				if (closed) throw new Error("Three texture store is closed.");
				const entry = entries.get(key) ?? createEntryFn(key, loadFn);
				entry.leases += 1;
				const shared = entry.shared;
				if (options?.bounds && shared.boundsLoad === undefined) {
					shared.boundsLoad = shared.load.then(async (texture) => {
						const bounds = await runPromiseFn(readArtworkBoundsFx(texture));
						shared.bounds = bounds;
						return bounds;
					});
					void shared.boundsLoad.catch(() => undefined);
				}
				if (options?.shadow && shared.shadowLoad === undefined) {
					shared.shadowLoad = shared.load.then(async (texture) => {
						const masks = await runPromiseFn(
							createArtworkShadowTextureFx(texture).pipe(Effect.delay(1)),
						);
						shared.shadowTexture = masks.shadow;
						shared.occlusionTexture = masks.occlusion;
						// A derived source grows every Store's shared allocation, including regular idle pins.
						for (const onShadowReadyFn of [
							...shared.stores,
						])
							onShadowReadyFn();
						return masks;
					});
				}
				const shadowLoad =
					options?.shadow && shared.shadowLoad !== undefined
						? shared.shadowLoad
						: Promise.resolve(undefined);
				// Acquisition starts the shared bake even if its consumer retires before awaiting readiness.
				void shadowLoad.catch(() => undefined);
				const boundsLoad = options?.bounds ? shared.boundsLoad : undefined;
				let released = false;
				return {
					alphaBoundsFx:
						boundsLoad === undefined
							? undefined
							: Effect.tryPromise({
									try: () => boundsLoad,
									catch: (cause) => cause,
								}),
					shadowTextureFx: Effect.tryPromise({
						try: async () => (await shadowLoad)?.shadow,
						catch: (cause) => cause,
					}),
					occlusionTextureFx: Effect.tryPromise({
						try: async () => (await shadowLoad)?.occlusion,
						catch: (cause) => cause,
					}),
					textureFx: Effect.tryPromise({
						try: () => entry.shared.load,
						catch: (cause) => cause,
					}),
					releaseFn: () => {
						if (released) return;
						released = true;
						entry.leases -= 1;
						if (entry.leases > 0 || entries.get(key) !== entry) return;
						if (
							entry.texture === undefined ||
							(shared.boundsLoad !== undefined && shared.bounds === undefined) ||
							(shared.shadowLoad !== undefined && shared.shadowTexture === undefined)
						) {
							unloadFn(entry);
							return;
						}
						entry.idleOrder = ++idleClock;
						evictIdleFn();
					},
				};
			};

			const acquireTextureFn = (
				source: MediaUrl,
				options?: {
					readonly shadow?: boolean;
					readonly linear?: boolean;
					readonly bounds?: boolean;
				},
			) => {
				const key = JSON.stringify([
					"artwork",
					options?.linear ?? false,
					readMediaUrlKeyFn(source),
				]);
				return acquireEntryFn(
					key,
					() => {
						const load = (sharedUnloadsByKey.get(key) ?? Promise.resolve())
							.catch(() => undefined)
							.then(() =>
								runPromiseFn(
									useMediaUrlFx(source, (url) =>
										Effect.tryPromise({
											try: async () => {
												const texture = await new TextureLoader().loadAsync(
													url,
												);
												const image: unknown = texture.image;
												try {
													if (image instanceof HTMLImageElement)
														await image.decode();
												} catch (cause) {
													texture.dispose();
													throw cause;
												}
												texture.colorSpace = options?.linear
													? NoColorSpace
													: SRGBColorSpace;
												texture.generateMipmaps = false;
												texture.minFilter = texture.magFilter =
													LinearFilter;
												return texture;
											},
											catch: (cause) => cause,
										}),
									),
								),
							);
						return {
							key,
							load,
							stores: new Set(),
							disposeFn: async () => {
								(await load).dispose();
							},
						};
					},
					options,
				);
			};

			return {
				acquireFn: acquireTextureFn,
				acquireMaterialFn: (material, options) => {
					const albedo = acquireTextureFn(material.albedo, {
						...options,
						bounds: true,
					});
					const normal =
						material.normal === undefined
							? undefined
							: acquireTextureFn(material.normal, {
									linear: true,
								});
					const emission = material.definition.emissive;
					const emissive =
						emission === undefined ||
						emission.intensity === 0 ||
						material.emissive === undefined
							? undefined
							: acquireTextureFn(material.emissive);
					const bloomKey = `material-bloom:linear:128:${JSON.stringify([
						readMediaUrlKeyFn(material.albedo),
						material.emissive === undefined
							? null
							: readMediaUrlKeyFn(material.emissive),
						emission?.bloom.radius,
					])}`;
					const bloom =
						emission === undefined ||
						emission.intensity === 0 ||
						emission.bloom.intensity === 0 ||
						emission.bloom.radius === 0
							? undefined
							: acquireEntryFn(bloomKey, () => {
									const load = (
										sharedUnloadsByKey.get(bloomKey) ?? Promise.resolve()
									)
										.catch(() => undefined)
										.then(() =>
											runPromiseFn(
												createMaterialBloomTextureFx({
													silhouette: material.albedo,
													emissive: material.emissive,
													radius: emission.bloom.radius,
												}),
											),
										);
									return {
										key: bloomKey,
										load,
										stores: new Set(),
										disposeFn: async () => {
											(await load).dispose();
										},
									};
								});
					const glowDefinition = material.definition.glow;
					const glow =
						glowDefinition === undefined ||
						glowDefinition.intensity === 0 ||
						material.glow === undefined
							? undefined
							: acquireTextureFn(material.glow);
					const glowBloomKey = `material-glow-bloom:linear:128:${JSON.stringify([
						material.glow === undefined ? null : readMediaUrlKeyFn(material.glow),
						glowDefinition?.bloom.radius,
					])}`;
					const glowBloom =
						glow === undefined ||
						glowDefinition === undefined ||
						glowDefinition.bloom.intensity === 0 ||
						glowDefinition.bloom.radius === 0
							? undefined
							: acquireEntryFn(glowBloomKey, () => {
									const load = (
										sharedUnloadsByKey.get(glowBloomKey) ?? Promise.resolve()
									)
										.catch(() => undefined)
										.then(() =>
											runPromiseFn(
												createMaterialBloomTextureFx({
													emissive: material.glow,
													radius: glowDefinition.bloom.radius,
												}),
											),
										);
									return {
										key: glowBloomKey,
										load,
										stores: new Set(),
										disposeFn: async () => {
											(await load).dispose();
										},
									};
								});
					const maps = [
						material.roughness,
						material.metallic,
						material.specular,
					];
					// Full-image, largest-source resolution; order and missing-map policy are part of this data recipe.
					const key = `material-rms:full:max:neutral-0.65-0-1:${JSON.stringify(maps.map((source) => (source === undefined ? null : readMediaUrlKeyFn(source))))}`;
					const surface = maps.every((source) => source === undefined)
						? undefined
						: acquireEntryFn(key, () => {
								const load = (sharedUnloadsByKey.get(key) ?? Promise.resolve())
									.catch(() => undefined)
									.then(() =>
										runPromiseFn(createMaterialSurfaceTextureFx(material)),
									);
								return {
									key,
									load,
									stores: new Set(),
									disposeFn: async () => {
										(await load).dispose();
									},
								};
							});
					return {
						...albedo,
						normalTextureFx: normal?.textureFx,
						surfaceTextureFx: surface?.textureFx,
						emissiveTextureFx: emissive?.textureFx,
						bloomTextureFx: bloom?.textureFx,
						glowTextureFx: glow?.textureFx,
						glowBloomTextureFx: glowBloom?.textureFx,
						releaseFn: () => {
							albedo.releaseFn();
							normal?.releaseFn();
							surface?.releaseFn();
							emissive?.releaseFn();
							bloom?.releaseFn();
							glow?.releaseFn();
							glowBloom?.releaseFn();
						},
					};
				},
				closeFx: Effect.tryPromise({
					try: async () => {
						if (!closed) {
							closed = true;
							for (const entry of Array.from(entries.values())) unloadFn(entry);
						}
						await Promise.allSettled(Array.from(unloads));
						if (unloadFailure !== undefined) throw unloadFailure;
					},
					catch: (cause) => cause,
				}),
			};
		}),
);
