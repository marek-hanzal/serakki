// long-file: 421 lines; one leased texture cache: per-store leases, process-shared entries, idle decoded budget, load permits and material texture sets share the same entry maps and unload lifecycle.
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { MaterialBakeSchema } from "~/artwork-material/schema/MaterialBakeSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { readMediaBytesFx } from "~/resource-delivery/fx/readMediaBytesFx";
import { Cause, Effect, Exit, Option, Semaphore } from "effect";
import { match, P } from "ts-pattern";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import {
	DataTexture,
	RGBAFormat,
	HalfFloatType,
	LinearFilter,
	NoColorSpace,
	SRGBColorSpace,
	Texture,
} from "three/webgpu";
import { readTextureSizeFn } from "~/tile-rendering/fn/readTextureSizeFn";

type BakedBloomDimensions = Readonly<NonNullable<MaterialBakeSchema.Type["bloom"]>>;

interface SharedTextureEntry {
	readonly load: Promise<Exit.Exit<Texture, unknown>>;
	readonly key: string;
	readonly retireFn: () => void;
	readonly stores: Set<TextureEntry>;
}
interface TextureEntry {
	readonly shared: SharedTextureEntry;
	leases: number;
	decodedBytes: number | undefined;
}

// Active canvases share exact resource versions. A pending unload completes before that version reopens.
const sharedEntries = new Map<string, SharedTextureEntry>();
const sharedUnloadsByKey = new Map<string, Promise<void>>();
const defaultIdleBudgetBytes = 128 * 1024 * 1024;
// Transport retains compressed bytes until native decode finishes. Admit both under one permit.
const textureLoads = Semaphore.makeUnsafe(4);
const readDecodedBytesFn = (texture: Texture) => {
	const { width, height } = readTextureSizeFn(texture);
	return width * height * (texture.type === HalfFloatType ? 8 : 4);
};
const enabledHalo = {
	intensity: P.number.gt(0),
	bloom: {
		intensity: P.number.gt(0),
	},
};

/**
 * Shares exact prepared media versions across canvas remounts: active pins may exceed the idle
 * decoded budget, and each load slot covers transport and native decode together. Game performs no
 * pixel bake; derived maps and `Material.baked` metadata come from Studio Material Bake. The final
 * pin aborts transport and joins any in-flight decode.
 */
export const createTextureStoreFx = Effect.fn("createTextureStoreFx")(
	(idleBudgetBytes = defaultIdleBudgetBytes) =>
		Effect.gen(function* (): Effect.fn.Return<TextureStore> {
			const context = yield* Effect.context<never>();
			const runExitFn = Effect.runPromiseExitWith(context);
			const entries = new Map<string, TextureEntry>();
			const unloads = new Set<Promise<void>>();
			const failures = new Set<Cause.Cause<unknown>>();
			let closed = false;
			let idleDecodedTextureBytes = 0;

			const unloadFn = (entry: TextureEntry) => {
				const shared = entry.shared;
				if (entries.get(shared.key) !== entry) return;
				if (entry.leases === 0 && entry.decodedBytes !== undefined)
					idleDecodedTextureBytes -= entry.decodedBytes;
				entries.delete(shared.key);
				shared.stores.delete(entry);
				if (shared.stores.size > 0) return;
				sharedEntries.delete(shared.key);
				shared.retireFn();
				const unload = shared.load.then((exit) => {
					if (Exit.isSuccess(exit)) exit.value.dispose();
				});
				unloads.add(unload);
				sharedUnloadsByKey.set(shared.key, unload);
				void unload
					.catch((error) => failures.add(Cause.die(error)))
					.finally(() => {
						unloads.delete(unload);
						if (sharedUnloadsByKey.get(shared.key) === unload)
							sharedUnloadsByKey.delete(shared.key);
					});
			};
			const evictIdleFn = () => {
				for (const entry of entries.values()) {
					if (idleDecodedTextureBytes <= idleBudgetBytes) break;
					if (entry.leases === 0 && entry.decodedBytes !== undefined) unloadFn(entry);
				}
			};
			const acquireFn = (
				source: MediaUrl,
				linear = false,
				dimensions?: BakedBloomDimensions,
			) => {
				if (closed) throw new Error("Three texture store is closed.");
				const key = JSON.stringify([
					readMediaUrlKeyFn(source),
					linear,
					dimensions,
				]);
				let entry = entries.get(key);
				if (entry === undefined) {
					let shared = sharedEntries.get(key);
					if (shared === undefined) {
						const controller = new AbortController();
						let allocated: Texture | undefined;
						const loadFx = Effect.gen(function* () {
							const bytes = yield* readMediaBytesFx(source);
							if (dimensions === undefined) {
								// Native bitmap decode cannot be aborted. Join it before disposing an interrupted load.
								return yield* Effect.tryPromise({
									try: async () => {
										// HTML images can rasterize synchronously on first WebGPU upload.
										const bitmap = await createImageBitmap(
											new Blob([
												bytes,
											]),
											{
												imageOrientation: "flipY",
												premultiplyAlpha: "none",
											},
										);
										const texture = new Texture(bitmap);
										allocated = texture;
										texture.flipY = false;
										texture.addEventListener("dispose", () => bitmap.close());
										return texture;
									},
									catch: (error) => error,
								}).pipe(Effect.uninterruptible);
							}
							const texture = new DataTexture(
								new Uint16Array(
									bytes.buffer,
									bytes.byteOffset,
									bytes.byteLength / 2,
								),
								dimensions.width,
								dimensions.height,
								RGBAFormat,
								HalfFloatType,
							);
							allocated = texture;
							texture.flipY = true;
							return texture;
						});
						const load = (sharedUnloadsByKey.get(key) ?? Promise.resolve())
							.catch(() => undefined)
							.then(() =>
								runExitFn(
									loadFx.pipe(
										Effect.tap((texture) =>
											Effect.sync(() => {
												texture.colorSpace = linear
													? NoColorSpace
													: SRGBColorSpace;
												texture.generateMipmaps = false;
												texture.minFilter = texture.magFilter =
													LinearFilter;
												texture.needsUpdate = true;
											}),
										),
										Effect.onExit((exit) =>
											Exit.isFailure(exit) && allocated !== undefined
												? Effect.sync(() => allocated?.dispose())
												: Effect.void,
										),
										textureLoads.withPermits(1),
									),
									{
										signal: controller.signal,
									},
								),
							);
						shared = {
							key,
							load,
							stores: new Set(),
							retireFn: () => controller.abort(),
						};
						sharedEntries.set(key, shared);
					}
					const created: TextureEntry = {
						shared,
						leases: 0,
						decodedBytes: undefined,
					};
					entry = created;
					entries.set(key, entry);
					shared.stores.add(entry);
					void shared.load.then((exit) => {
						if (Exit.isSuccess(exit))
							created.decodedBytes = readDecodedBytesFn(exit.value);
						else {
							if (
								!Cause.hasInterruptsOnly(exit.cause) &&
								Option.isNone(readExactCauseFailureFn(exit.cause))
							)
								failures.add(exit.cause);
							unloadFn(created);
						}
					});
				}
				const retained = entry;
				if (retained.leases === 0 && retained.decodedBytes !== undefined)
					idleDecodedTextureBytes -= retained.decodedBytes;
				retained.leases++;
				let released = false;
				return {
					textureFx: Effect.tryPromise({
						try: () => retained.shared.load,
						catch: (error) => error,
					}).pipe(
						Effect.flatMap((exit) =>
							Exit.isSuccess(exit)
								? Effect.succeed(exit.value)
								: Effect.failCause(exit.cause),
						),
					),
					releaseFn: () => {
						if (released) return;
						released = true;
						retained.leases--;
						if (retained.leases > 0 || entries.get(key) !== retained) return;
						if (retained.decodedBytes === undefined) unloadFn(retained);
						else {
							// Active entries do not participate in LRU order. A final release makes this the newest idle entry.
							entries.delete(key);
							entries.set(key, retained);
							idleDecodedTextureBytes += retained.decodedBytes;
							evictIdleFn();
						}
					},
				};
			};
			const optionalFx = <Value>(effect: Effect.Effect<Value, unknown>) =>
				effect.pipe(
					Effect.catchCause((cause) =>
						Option.isSome(readExactCauseFailureFn(cause))
							? Effect.succeed(undefined)
							: Effect.failCause(cause),
					),
				);
			const maskFx = (
				imageFx: Effect.Effect<Texture, unknown> | undefined,
				data: Readonly<MaterialBakeSchema.Type["mask"]> | undefined,
			) =>
				imageFx === undefined || data === undefined
					? Effect.succeed(undefined)
					: optionalFx(
							imageFx.pipe(
								Effect.map((texture) => ({
									texture,
									...data,
								})),
							),
						);
			const acquireAdvancedMaterialFn: TextureStore["acquireAdvancedMaterialFn"] = (
				material,
			) => {
				const normal =
					material.normal === undefined ? undefined : acquireFn(material.normal, true);
				const transmission =
					material.transmission === undefined ||
					material.definition.translucency?.strength === 0
						? undefined
						: acquireFn(material.transmission, true);
				const surface =
					material.surface === undefined ? undefined : acquireFn(material.surface, true);
				return {
					normalTextureFx: normal?.textureFx,
					transmissionTextureFx:
						transmission === undefined ? undefined : optionalFx(transmission.textureFx),
					surfaceTextureFx:
						surface === undefined ? undefined : optionalFx(surface.textureFx),
					releaseFn: () => {
						normal?.releaseFn();
						transmission?.releaseFn();
						surface?.releaseFn();
					},
				};
			};
			return {
				acquireMaterialFn: (material, options) => {
					const leases: Array<ReturnType<typeof acquireFn>> = [];
					const takeFn = (
						source: MediaUrl | undefined,
						linear = false,
						dimensions?: BakedBloomDimensions,
					) => {
						if (source === undefined) return undefined;
						const lease = acquireFn(source, linear, dimensions);
						leases.push(lease);
						return lease;
					};
					const definition = material.definition;
					const albedo = acquireFn(material.albedo);
					leases.push(albedo);
					const advanced =
						options?.advancedMaterials === false
							? undefined
							: acquireAdvancedMaterialFn(material);
					const emission = definition.emissive;
					const glow = definition.glow;
					const emissiveTextureFx = takeFn(
						emission?.intensity === 0 ? undefined : material.emissive,
					)?.textureFx;
					const glowTextureFx = takeFn(
						glow?.intensity === 0 ? undefined : material.glow,
					)?.textureFx;
					const bloom = match(definition)
						.with(
							{
								emissive: enabledHalo,
								baked: {
									bloom: P.select(P.not(undefined)),
								},
							},
							(dimensions) => takeFn(material.bloom, true, dimensions)?.textureFx,
						)
						.otherwise(() => undefined);
					const glowBloom = match(definition)
						.with(
							{
								glow: enabledHalo,
								baked: {
									glowBloom: P.select(P.not(undefined)),
								},
							},
							(dimensions) => takeFn(material.glowBloom, true, dimensions)?.textureFx,
						)
						.otherwise(() => undefined);
					const mask = definition.baked?.mask;
					const masksEnabled = options?.shadow && mask !== undefined;
					const maskImageFx = takeFn(
						masksEnabled ? material.mask : undefined,
						true,
					)?.textureFx;
					return {
						textureFx: albedo.textureFx,
						normalTextureFx: advanced?.normalTextureFx,
						emissiveTextureFx,
						glowTextureFx,
						alphaBoundsFx:
							definition.baked === undefined
								? undefined
								: Effect.succeed(definition.baked.alphaBounds),
						transmissionTextureFx: advanced?.transmissionTextureFx,
						surfaceTextureFx: advanced?.surfaceTextureFx,
						bloomTextureFx: bloom === undefined ? undefined : optionalFx(bloom),
						glowBloomTextureFx:
							glowBloom === undefined ? undefined : optionalFx(glowBloom),
						maskTextureFx: maskFx(maskImageFx, mask),
						releaseFn: () => {
							advanced?.releaseFn();
							for (const lease of leases) lease.releaseFn();
						},
					};
				},
				acquireAdvancedMaterialFn,
				readMemoryFn: () => {
					let activeDecodedTextureBytes = 0,
						activeDecodedTextures = 0,
						idleDecodedTextures = 0,
						pendingTextureLoads = 0;
					for (const entry of entries.values()) {
						if (entry.decodedBytes === undefined) pendingTextureLoads++;
						else if (entry.leases === 0) {
							idleDecodedTextures++;
						} else {
							activeDecodedTextures++;
							activeDecodedTextureBytes += entry.decodedBytes;
						}
					}
					return {
						activeDecodedTextureBytes,
						idleDecodedTextureBytes,
						activeDecodedTextures,
						idleDecodedTextures,
						pendingTextureLoads,
						idleTextureBudgetBytes: idleBudgetBytes,
					};
				},
				closeFx: Effect.tryPromise({
					try: async () => {
						if (!closed) {
							closed = true;
							for (const entry of [
								...entries.values(),
							])
								unloadFn(entry);
						}
						await Promise.allSettled([
							...unloads,
						]);
					},
					catch: (error) => error,
				}).pipe(
					Effect.flatMap(() =>
						Effect.suspend(() =>
							failures.size === 0
								? Effect.void
								: Effect.failCause(
										[
											...failures,
										].reduce(Cause.combine, Cause.empty),
									),
						),
					),
				),
			};
		}),
);
