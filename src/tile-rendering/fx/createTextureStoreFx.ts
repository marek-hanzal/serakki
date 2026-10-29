import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import { Effect } from "effect";
import { Assets, Texture } from "pixi.js";
import { createArtworkShadowTextureFx } from "~/tile-rendering/fx/createArtworkShadowTextureFx";

interface SharedTextureEntry {
	readonly load: Promise<Texture>;
	readonly key: string;
	readonly transport: {
		url: string;
	};
	readonly stores: Set<() => void>;
	shadowLoad?: Promise<createArtworkShadowTextureFx.Textures>;
	shadowTexture?: Texture;
	occlusionTexture?: Texture;
}

interface TextureEntry {
	readonly shared: SharedTextureEntry;
	readonly onShadowReadyFn: () => void;
	idleOrder: number;
	leases: number;
	texture: Texture | undefined;
}

// Pixi Assets caches and destroys textures globally, so leases and unload barriers must
// outlive an individual route. Each route's active and idle entries hold one shared pin.
const sharedEntries = new Map<string, SharedTextureEntry>();
const sharedUnloadsByUrl = new Map<string, Promise<void>>();

const defaultIdleBudgetBytes = 64 * 1024 * 1024;

const estimateTextureBytesFn = (texture: Texture) =>
	Math.max(0, texture.source.pixelWidth) * Math.max(0, texture.source.pixelHeight) * 4;

/** Shares active Pixi textures and retains only a bounded decoded idle working set. */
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
								if (shared.shadowLoad === undefined) return;
								const masks = yield* Effect.tryPromise({
									try: () => shared.shadowLoad ?? Promise.resolve(undefined),
									catch: (cause) => cause,
								}).pipe(Effect.catch(() => Effect.succeed(undefined)));
								if (masks !== undefined)
									yield* Effect.sync(() => masks.occlusion.destroy(true)).pipe(
										Effect.ensuring(
											Effect.sync(() => masks.shadow.destroy(true)),
										),
									);
							}).pipe(
								Effect.ensuring(
									Effect.promise(() => Assets.unload(shared.transport.url)),
								),
							),
						),
					() => undefined,
				);
				unloads.add(unload);
				sharedUnloadsByUrl.set(shared.key, unload);
				void unload
					.catch((cause) => {
						unloadFailure ??= cause;
					})
					.finally(() => {
						unloads.delete(unload);
						if (sharedUnloadsByUrl.get(shared.key) === unload)
							sharedUnloadsByUrl.delete(shared.key);
					});
			};

			const evictIdleFn = () => {
				const idle = Array.from(entries.values())
					.filter((entry) => entry.leases === 0 && entry.texture !== undefined)
					.map((entry) => ({
						entry,
						estimatedBytes:
							estimateTextureBytesFn(entry.texture ?? Texture.EMPTY) +
							(entry.shared.shadowTexture === undefined
								? 0
								: estimateTextureBytesFn(entry.shared.shadowTexture)) +
							(entry.shared.occlusionTexture === undefined
								? 0
								: estimateTextureBytesFn(entry.shared.occlusionTexture)),
					}))
					.sort((left, right) => left.entry.idleOrder - right.entry.idleOrder);
				let idleBytes = idle.reduce((total, entry) => total + entry.estimatedBytes, 0);
				for (const { entry, estimatedBytes } of idle) {
					if (idleBytes <= idleBudgetBytes) break;
					idleBytes -= estimatedBytes;
					unloadFn(entry);
				}
			};

			const createEntryFn = (source: MediaUrl) => {
				const url = readMediaUrlKeyFn(source);
				let shared = sharedEntries.get(url);
				if (shared === undefined) {
					const transport = {
						url,
					};
					shared = {
						load: (sharedUnloadsByUrl.get(url) ?? Promise.resolve())
							.catch(() => undefined)
							.then(() =>
								runPromiseFn(
									useMediaUrlFx(source, (actualUrl) =>
										Effect.tryPromise({
											try: () => {
												transport.url = actualUrl;
												return Assets.load<Texture>({
													parser: "texture",
													src: actualUrl,
												});
											},
											catch: (cause) => cause,
										}),
									),
								),
							),
						stores: new Set(),
						key: url,
						transport,
					};
					sharedEntries.set(url, shared);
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
				entries.set(url, entry);
				return entry;
			};

			const acquireFn = (
				source: MediaUrl,
				options?: {
					readonly shadow?: boolean;
				},
			): TextureStore.Lease => {
				const url = readMediaUrlKeyFn(source);
				if (closed) throw new Error("Pixi texture store is closed.");
				const entry = entries.get(url) ?? createEntryFn(source);
				entry.leases += 1;
				const shared = entry.shared;
				if (options?.shadow && shared.shadowLoad === undefined) {
					shared.shadowLoad = shared.load.then(async (texture) => {
						const masks = await runPromiseFn(createArtworkShadowTextureFx(texture));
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
				let released = false;
				return {
					shadowTextureFx: Effect.tryPromise({
						try: async () => (await shadowLoad)?.shadow ?? Texture.EMPTY,
						catch: (cause) => cause,
					}),
					occlusionTextureFx: Effect.tryPromise({
						try: async () => (await shadowLoad)?.occlusion ?? Texture.EMPTY,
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
						if (entry.leases > 0 || entries.get(url) !== entry) return;
						if (
							entry.texture === undefined ||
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

			return {
				acquireFn,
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
