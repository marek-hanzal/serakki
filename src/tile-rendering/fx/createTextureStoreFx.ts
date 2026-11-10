import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { MaterialBakeSchema } from "~/artwork-material/schema/MaterialBakeSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { readMediaBytesFx } from "~/resource-delivery/fx/readMediaBytesFx";
import { Cause, Effect, Exit, Option } from "effect";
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

interface SharedTextureEntry {
	readonly load: Promise<Exit.Exit<Texture, unknown>>;
	readonly key: string;
	readonly retireFn: () => void;
	readonly stores: Set<TextureEntry>;
}
interface TextureEntry {
	readonly shared: SharedTextureEntry;
	idleOrder: number;
	leases: number;
	texture: Texture | undefined;
}

// Active canvases share exact resource versions. A pending unload completes before that version reopens.
const sharedEntries = new Map<string, SharedTextureEntry>();
const sharedUnloadsByKey = new Map<string, Promise<void>>();
const defaultIdleBudgetBytes = 64 * 1024 * 1024;
const enabledHalo = {
	intensity: P.number.gt(0),
	bloom: {
		intensity: P.number.gt(0),
	},
};

export const createTextureStoreFx = Effect.fn("createTextureStoreFx")(
	(idleBudgetBytes = defaultIdleBudgetBytes) =>
		Effect.gen(function* (): Effect.fn.Return<TextureStore> {
			const context = yield* Effect.context<never>();
			const runExitFn = Effect.runPromiseExitWith(context);
			const entries = new Map<string, TextureEntry>();
			const unloads = new Set<Promise<void>>();
			const failures = new Set<Cause.Cause<unknown>>();
			let closed = false;
			let idleClock = 0;

			const unloadFn = (entry: TextureEntry) => {
				const shared = entry.shared;
				if (entries.get(shared.key) !== entry) return;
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
				const idle = [
					...entries.values(),
				]
					.filter((entry) => entry.leases === 0 && entry.texture !== undefined)
					.sort((a, b) => a.idleOrder - b.idleOrder);
				const sizeFn = (entry: TextureEntry) => {
					if (entry.texture === undefined) return 0;
					const { width, height } = readTextureSizeFn(entry.texture);
					return width * height * (entry.texture.type === HalfFloatType ? 8 : 4);
				};
				let bytes = idle.reduce((sum, entry) => sum + sizeFn(entry), 0);
				for (const entry of idle) {
					if (bytes <= idleBudgetBytes) break;
					bytes -= sizeFn(entry);
					unloadFn(entry);
				}
			};
			const acquireFn = (
				source: MediaUrl,
				linear = false,
				dimensions?: {
					readonly width: number;
					readonly height: number;
				},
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
						idleOrder: 0,
						texture: undefined,
					};
					entry = created;
					entries.set(key, entry);
					shared.stores.add(entry);
					void shared.load.then((exit) => {
						if (Exit.isSuccess(exit)) created.texture = exit.value;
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
						if (retained.texture === undefined) unloadFn(retained);
						else {
							retained.idleOrder = ++idleClock;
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
			return {
				acquireMaterialFn: (material, options) => {
					const leases: Array<ReturnType<typeof acquireFn>> = [];
					const takeFn = (
						source: MediaUrl | undefined,
						linear = false,
						dimensions?: {
							readonly width: number;
							readonly height: number;
						},
					) => {
						if (source === undefined) return undefined;
						const lease = acquireFn(source, linear, dimensions);
						leases.push(lease);
						return lease;
					};
					const definition = material.definition;
					const albedo = acquireFn(material.albedo);
					leases.push(albedo);
					const normalTextureFx = takeFn(material.normal, true)?.textureFx;
					const transmission = takeFn(
						definition.translucency?.strength === 0 ? undefined : material.transmission,
						true,
					)?.textureFx;
					const surface = takeFn(material.surface, true)?.textureFx;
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
						normalTextureFx,
						emissiveTextureFx,
						glowTextureFx,
						alphaBoundsFx:
							definition.baked === undefined
								? undefined
								: Effect.succeed(definition.baked.alphaBounds),
						transmissionTextureFx:
							transmission === undefined ? undefined : optionalFx(transmission),
						surfaceTextureFx: surface === undefined ? undefined : optionalFx(surface),
						bloomTextureFx: bloom === undefined ? undefined : optionalFx(bloom),
						glowBloomTextureFx:
							glowBloom === undefined ? undefined : optionalFx(glowBloom),
						maskTextureFx: maskFx(maskImageFx, mask),
						releaseFn: () => {
							for (const lease of leases) lease.releaseFn();
						},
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
