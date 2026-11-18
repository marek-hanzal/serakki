// @vitest-environment jsdom
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { Effect } from "effect";
import { Mesh, MeshBasicMaterial, type Texture } from "three/webgpu";
import {
	createTestTexture,
	createTestShadowMask,
} from "~test/tile-rendering/support/createTestTexture";
import { describe, expect, it, vi } from "vitest";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import { updateTileActorFx } from "~/tile-rendering/fx/updateTileActorFx";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { ArtworkBounds } from "~/tile-rendering/type/ArtworkBounds";
const ActorIds = {
	spawn: 10069,
};

const Uids = {
	water: 1025,
};

const SurfaceIds = {
	home: 9001,
};

const whiteTexture = createTestTexture();

const palette = {
	accent: 0xf05bb8,
	danger: 0,
	overlay: 0,
} satisfies ScenePalette;

const createItem = ({
	emissive = false,
	glow = false,
	normal = false,
	surface = false,
	sourceUrl = "resource:old",
	materialUids = {
		material: 301,
		artwork: 302,
		emissive: 303,
		glow: 304,
		normal: 305,
		roughness: 306,
	},
}: {
	readonly emissive?: boolean;
	readonly glow?: boolean;
	readonly normal?: boolean;
	readonly surface?: boolean;
	readonly sourceUrl?: string;
	readonly materialUids?: {
		readonly material: number;
		readonly artwork: number;
		readonly emissive: number;
		readonly glow: number;
		readonly normal: number;
		readonly roughness: number;
	};
} = {}) =>
	({
		id: ActorIds.spawn,
		itemUid: Uids.water,

		location: {
			space: SurfaceIds.home,
			position: {
				x: 0,
				y: 0,
			},
		},

		shortcutAvailable: false,
		running: false,

		artworkScale: 0.8,
		material: {
			...createTestArtworkMaterial({
				materialUid: materialUids.material,
				artworkUid: materialUids.artwork,
				albedo: sourceUrl,
			}),
			definition: {
				...createTestArtworkMaterial({
					materialUid: materialUids.material,
					artworkUid: materialUids.artwork,
					albedo: sourceUrl,
				}).definition,
				emissive: emissive
					? {
							artworkUid: materialUids.emissive,
							color: "#FFFFFF",
							intensity: 2,
							bloom: {
								intensity: 1,
								radius: 0.2,
							},
						}
					: undefined,
				glow: glow
					? {
							scale: 1,
							artworkUid: materialUids.glow,
							color: "#FFFFFF",
							intensity: 2,
							offset: {
								x: 100,
								y: 0,
							},
							bloom: {
								intensity: 1,
								radius: 0.2,
							},
						}
					: undefined,
				normal: normal
					? {
							artworkUid: materialUids.normal,
							strength: sourceUrl === "resource:next" ? 2 : 1,
							influence: 0.6,
						}
					: undefined,
				roughness: surface
					? {
							artworkUid: materialUids.roughness,
							factor: 1,
						}
					: {
							factor: 0.65,
						},
			},
		},
	}) satisfies TileActorItem;

const createControlledTextures = (
	controlledShadows = false,
	controlledNormals = false,
	controlledSurfaces = false,
	alphaBoundsFx?: Effect.Effect<ArtworkBounds>,
) => {
	const rejects = new Map<string, (cause: unknown) => void>();
	const releases = new Map<string, ReturnType<typeof vi.fn>>();
	const resolves = new Map<string, (texture: Texture) => void>();
	const acquireFn = (
		source: MediaUrl,
		options?: {
			readonly shadow?: boolean;
		},
	) => {
		const url = readMediaUrlKeyFn(source);
		const releaseFn = vi.fn();
		releases.set(url, releaseFn);
		return {
			releaseFn,
			maskTextureFx:
				controlledShadows && options?.shadow
					? Effect.promise(
							() =>
								new Promise<Texture>((resolve) => {
									resolves.set(`mask:${url}`, resolve);
								}),
						).pipe(Effect.map(createTestShadowMask))
					: Effect.succeed(undefined),
			textureFx: Effect.promise(
				() =>
					new Promise<Texture>((resolve, reject) => {
						resolves.set(url, resolve);
						rejects.set(url, reject);
					}),
			),
		};
	};
	const textures = {
		acquireMaterialFn: (
			material: ArtworkMaterial,
			options?: {
				readonly shadow?: boolean;
			},
		) => {
			const url = readMediaUrlKeyFn(material.albedo);
			return {
				...acquireFn(material.albedo, options),
				alphaBoundsFx,
				emissiveTextureFx:
					material.definition.emissive?.artworkUid === undefined
						? undefined
						: acquireFn(`emissive:${url}`).textureFx,
				bloomTextureFx:
					material.definition.emissive === undefined
						? undefined
						: acquireFn(`bloom:${url}`).textureFx,
				glowTextureFx:
					material.definition.glow === undefined
						? undefined
						: acquireFn(`glow:${url}`).textureFx,
				glowBloomTextureFx:
					material.definition.glow === undefined
						? undefined
						: acquireFn(`glow-bloom:${url}`).textureFx,
			};
		},
		acquireAdvancedMaterialFn: (material: ArtworkMaterial) => {
			const url = readMediaUrlKeyFn(material.albedo);
			const releaseFn = vi.fn();
			releases.set(`advanced:${url}`, releaseFn);
			return {
				releaseFn,
				normalTextureFx:
					controlledNormals && material.definition.normal !== undefined
						? Effect.promise(
								() =>
									new Promise<Texture>((resolve) =>
										resolves.set(`normal:${url}`, resolve),
									),
							)
						: undefined,
				surfaceTextureFx:
					controlledSurfaces && material.definition.roughness?.artworkUid !== undefined
						? Effect.promise(
								() =>
									new Promise<Texture>((resolve) =>
										resolves.set(`surface:${url}`, resolve),
									),
							)
						: undefined,
			};
		},
	} satisfies TextureStore.Materials;
	return {
		rejects,
		releases,
		resolves,
		textures,
	};
};

const createFrames = () => {
	const invalidate = vi.fn();
	const reportCriticalFailureFn = vi.fn();
	return {
		frames: {
			addBeforeRenderListenerFx: () => Effect.succeed(() => {}),
			closeFx: Effect.void,
			prepareFx: Effect.void,
			flushFx: Effect.void,
			invalidateFx: Effect.sync(invalidate),
			reportCriticalFailureFn,
			scheduleAfterRenderFx: () => Effect.succeed(() => {}),
			scheduleFx: () => Effect.succeed(() => {}),
		},
		invalidate,
		reportCriticalFailureFn,
	};
};

const createActor = ({
	advancedMaterials,
	item = createItem(),
	textures,
}: {
	readonly advancedMaterials?: boolean;
	readonly item?: TileActorItem;
	readonly textures: TextureStore.Materials;
}) => {
	const { frames, invalidate } = createFrames();
	const actor = Effect.runSync(
		createTileActorFx({
			advancedMaterials,
			frames,
			item,
			textures,
		}),
	);
	return {
		actor,
		frames,
		invalidate,
	};
};

describe("texture readiness", () => {
	it("reports one required texture failure against the owning scene", async () => {
		const { rejects, textures } = createControlledTextures();
		const { actor, frames } = createActor({
			textures,
		});
		const failure = new Error("texture unavailable");

		await vi.waitFor(() => {
			expect(rejects.has("resource:old")).toBe(true);
		});
		rejects.get("resource:old")?.(failure);

		await vi.waitFor(() => {
			expect(frames.reportCriticalFailureFn).toHaveBeenCalledOnce();
		});
		expect(frames.reportCriticalFailureFn).toHaveBeenCalledWith(failure);
		expect(actor.currentVisual.textureState).toBe("failed");
	});

	it("keeps base artwork while only the enabled advanced maps load and rejects retired maps", async () => {
		const { resolves, releases, textures } = createControlledTextures(false, true, true);
		const { actor, frames } = createActor({
			advancedMaterials: false,
			item: createItem({
				normal: true,
				surface: true,
			}),
			textures,
		});
		const face = actor.currentVisual;
		const retiredMap = createTestTexture();
		try {
			await vi.waitFor(() => expect(resolves.has("resource:old")).toBe(true));
			resolves.get("resource:old")?.(whiteTexture);
			await vi.waitFor(() => expect(face.textureState).toBe("ready"));
			expect(releases.has("advanced:resource:old")).toBe(false);
			expect(resolves.has("normal:resource:old")).toBe(false);

			Effect.runSync(face.setAdvancedMaterialsFx(true));
			await vi.waitFor(() => expect(resolves.has("surface:resource:old")).toBe(true));
			const firstNormalFn = resolves.get("normal:resource:old");
			const firstSurfaceFn = resolves.get("surface:resource:old");
			const firstReleaseFn = releases.get("advanced:resource:old");
			expect(face.advancedMapsPending).toBe(true);
			expect(face.textureState).toBe("ready");
			Effect.runSync(face.setAdvancedMaterialsFx(false));
			expect(firstReleaseFn).toHaveBeenCalledOnce();
			Effect.runSync(face.setAdvancedMaterialsFx(true));
			await vi.waitFor(() =>
				expect(resolves.get("surface:resource:old")).not.toBe(firstSurfaceFn),
			);
			firstNormalFn?.(retiredMap);
			firstSurfaceFn?.(retiredMap);
			await new Promise<void>((resolve) => setTimeout(resolve, 0));
			expect(face.advancedMapsPending).toBe(true);
			expect(face.primaryNormal).toBeUndefined();
			expect(face.primarySurface).toBeUndefined();

			resolves.get("normal:resource:old")?.(whiteTexture);
			resolves.get("surface:resource:old")?.(whiteTexture);
			await vi.waitFor(() => expect(face.advancedMapsPending).toBe(false));
			expect(face.primaryNormal).toBe(whiteTexture);
			expect(face.primarySurface).toBe(whiteTexture);
			Effect.runSync(face.setAdvancedMaterialsFx(false));
			expect(face.primaryNormal).toBeUndefined();
			expect(face.primarySurface).toBeUndefined();
			expect(actor.currentVisual).toBe(face);
			expect(face.primary.material.map).toBe(whiteTexture);
			expect(releases.get("resource:old")).not.toHaveBeenCalled();
			expect(frames.reportCriticalFailureFn).not.toHaveBeenCalled();
		} finally {
			Effect.runSync(destroyTileActorFx(actor));
			retiredMap.dispose();
		}
	});

	it("keeps the current visual renderable while a delayed incoming revision loads", async () => {
		const { resolves, textures } = createControlledTextures(false, true, true);
		const { actor, frames } = createActor({
			item: createItem({
				normal: true,
				surface: true,
			}),
			textures,
		});
		const crossfades: Array<() => void> = [];
		const crossfadeArtworkFx = vi.fn(({ onCompleteFn }: { onCompleteFn: () => void }) =>
			Effect.sync(() => {
				crossfades.push(onCompleteFn);
			}),
		);
		const oldVisual = actor.currentVisual;

		const oldTexture = createTestTexture();
		const nextTexture = createTestTexture();
		const oldNormal = createTestTexture();
		const nextNormal = createTestTexture();
		const oldSurface = createTestTexture();
		const nextSurface = createTestTexture();

		await vi.waitFor(() => {
			expect(resolves.has("resource:old")).toBe(true);
		});
		resolves.get("resource:old")?.(oldTexture);
		resolves.get("normal:resource:old")?.(oldNormal);
		resolves.get("surface:resource:old")?.(oldSurface);
		await vi.waitFor(() => {
			expect(oldVisual.textureState).toBe("ready");
		});

		const nextItem = createItem({
			normal: true,
			surface: true,
			sourceUrl: "resource:next",
			materialUids: {
				material: 311,
				artwork: 312,
				emissive: 313,
				glow: 314,
				normal: 315,
				roughness: 316,
			},
		});
		Effect.runSync(
			updateTileActorFx({
				crossfadeArtworkFx,
				actor,
				frames,
				item: nextItem,
				palette,
				size: 80,
				textures,
			}),
		);

		await vi.waitFor(() => {
			expect(resolves.has("resource:next")).toBe(true);
		});
		expect(actor.currentVisual).toBe(oldVisual);
		expect(actor.pendingVisual).not.toBeNull();
		expect(oldVisual.closed).toBe(false);
		expect(oldVisual.primary.material.map).toBe(oldTexture);
		expect(oldVisual.primaryNormal).toBe(oldNormal);
		expect(oldVisual.primarySurface).toBe(oldSurface);
		expect(oldVisual.item.material.definition.normal?.strength).toBe(1);
		expect(crossfadeArtworkFx).not.toHaveBeenCalled();
		const pendingVisual = actor.pendingVisual;

		const transitionGeneration = actor.visualTransitionGeneration;
		const publishedBeforeCancel = vi.fn(() => {
			expect(actor.currentVisual).toBe(pendingVisual);
		});
		oldVisual.readyListeners.add({
			onCancelFn: publishedBeforeCancel,
			onReadyFn: () => {},
		});

		Effect.runSync(
			updateTileActorFx({
				crossfadeArtworkFx,
				actor,
				frames,
				item: {
					...nextItem,
				},
				palette,
				size: 80,
				textures,
			}),
		);
		expect(actor.pendingVisual).toBe(pendingVisual);
		expect(actor.visualTransitionGeneration).toBe(transitionGeneration);

		resolves.get("resource:next")?.(nextTexture);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(actor.currentVisual).toBe(oldVisual);
		expect(crossfadeArtworkFx).not.toHaveBeenCalled();
		resolves.get("normal:resource:next")?.(nextNormal);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(actor.currentVisual).toBe(oldVisual);
		expect(crossfadeArtworkFx).not.toHaveBeenCalled();
		resolves.get("surface:resource:next")?.(nextSurface);
		await vi.waitFor(() => {
			expect(actor.currentVisual.primary.material.map).toBe(nextTexture);
		});
		expect(actor.currentVisual.primary.material.map).toBe(nextTexture);
		expect(actor.currentVisual.primaryNormal).toBe(nextNormal);
		expect(actor.currentVisual.primarySurface).toBe(nextSurface);
		expect(actor.currentVisual.item.material.definition.normal?.strength).toBe(2);
		expect(oldVisual.primaryNormal).toBe(oldNormal);
		expect(oldVisual.primarySurface).toBe(oldSurface);
		expect(crossfadeArtworkFx).toHaveBeenCalledOnce();
		expect(oldVisual.closed).toBe(false);
		crossfades[0]?.();
		expect(actor.pendingVisual).toBeNull();
		expect(oldVisual.closed).toBe(true);

		expect(publishedBeforeCancel).toHaveBeenCalledOnce();

		Effect.runSync(destroyTileActorFx(actor));
		expect(actor.progressBar.parent).toBeNull();
		oldTexture.dispose();
		nextTexture.dispose();
		oldNormal.dispose();
		nextNormal.dispose();
		oldSurface.dispose();
		nextSurface.dispose();
	});

	it("retires an artwork pair while its material maps are pending without publishing late pixels", async () => {
		const { resolves, releases, textures } = createControlledTextures(false, true, true);
		const { actor, frames } = createActor({
			item: createItem({
				emissive: true,
				glow: true,
				normal: true,
				surface: true,
			}),
			textures,
		});
		const visual = actor.currentVisual;
		await vi.waitFor(() => expect(resolves.has("normal:resource:old")).toBe(true));
		resolves.get("resource:old")?.(whiteTexture);
		Effect.runSync(destroyTileActorFx(actor));
		resolves.get("normal:resource:old")?.(whiteTexture);
		resolves.get("surface:resource:old")?.(whiteTexture);
		resolves.get("emissive:resource:old")?.(whiteTexture);
		resolves.get("bloom:resource:old")?.(whiteTexture);
		resolves.get("glow:resource:old")?.(whiteTexture);
		resolves.get("glow-bloom:resource:old")?.(whiteTexture);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(visual.closed).toBe(true);
		expect(visual.primaryNormal).toBeUndefined();
		expect(visual.primarySurface).toBeUndefined();
		expect(visual.primaryEmissive).toBeUndefined();
		expect(visual.primaryBloom).toBeUndefined();
		expect(visual.primaryGlowTexture).toBeUndefined();
		expect(visual.primaryGlowBloom).toBeUndefined();
		expect(releases.get("resource:old")).toHaveBeenCalledOnce();
		expect(frames.reportCriticalFailureFn).not.toHaveBeenCalled();
	});

	it("ignores a superseded texture load after the desired artwork reverses", async () => {
		const { resolves, textures } = createControlledTextures(false, false, true);
		const canonical = createItem({
			surface: true,
		});
		const next = createItem({
			sourceUrl: "resource:next",
			materialUids: {
				material: 311,
				artwork: 312,
				emissive: 313,
				glow: 314,
				normal: 315,
				roughness: 316,
			},
			surface: true,
		});
		const { actor, frames } = createActor({
			item: canonical,
			textures,
		});
		await vi.waitFor(() => expect(resolves.has("resource:old")).toBe(true));
		const firstOldResolveFn = resolves.get("resource:old");
		firstOldResolveFn?.(whiteTexture);
		const originalSurface = createTestTexture();
		const staleSurface = createTestTexture();
		resolves.get("surface:resource:old")?.(originalSurface);
		await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
		const original = actor.currentVisual;

		const updateFn = (item: TileActorItem) =>
			Effect.runSync(
				updateTileActorFx({
					crossfadeArtworkFx: ({ onCompleteFn }) => Effect.sync(onCompleteFn),
					actor,
					frames,
					item,
					palette,
					size: 80,
					textures,
				}),
			);
		updateFn(next);
		const superseded = actor.pendingVisual;
		await vi.waitFor(() => expect(resolves.has("resource:next")).toBe(true));
		resolves.get("resource:next")?.(whiteTexture);
		updateFn(canonical);
		expect(superseded?.closed).toBe(true);
		expect(actor.currentVisual).toBe(original);
		expect(actor.pendingVisual).toBeNull();
		expect(resolves.get("resource:old")).toBe(firstOldResolveFn);
		resolves.get("surface:resource:next")?.(staleSurface);
		await Promise.resolve();
		await Promise.resolve();
		expect(actor.currentVisual).toBe(original);
		expect(original.closed).toBe(false);
		expect(original.primarySurface).toBe(originalSurface);
		expect(superseded?.primarySurface).toBeUndefined();
		Effect.runSync(destroyTileActorFx(actor));
		originalSurface.dispose();
		staleSurface.dispose();
	});

	it("waits for emission, Glow, bloom and the shared mask before publishing the complete artwork revision", async () => {
		let resolveBoundsFn: ((bounds: ArtworkBounds) => void) | undefined;
		const bounds = {
			left: 0.125,
			top: 0.25,
			right: 0.75,
			bottom: 0.875,
		};
		const alphaBoundsFx = Effect.promise(
			() =>
				new Promise<ArtworkBounds>((resolve) => {
					resolveBoundsFn = resolve;
				}),
		);
		const { resolves, textures } = createControlledTextures(true, false, false, alphaBoundsFx);

		const { actor } = createActor({
			item: createItem({
				sourceUrl: "resource:primary",
				materialUids: {
					material: 321,
					artwork: 322,
					emissive: 323,
					glow: 324,
					normal: 325,
					roughness: 326,
				},
				emissive: true,
				glow: true,
			}),
			textures,
		});
		const visual = actor.currentVisual;
		const primary = createTestTexture();

		await vi.waitFor(() => {
			expect(resolves.has("resource:primary")).toBe(true);
			expect(resolves.has("emissive:resource:primary")).toBe(true);
			expect(resolves.has("bloom:resource:primary")).toBe(true);
			expect(resolves.has("glow:resource:primary")).toBe(true);
			expect(resolves.has("glow-bloom:resource:primary")).toBe(true);
		});
		resolves.get("resource:primary")?.(primary);
		await Promise.resolve();
		await Promise.resolve();
		expect(visual.textureState).toBe("loading");
		expect(visual.primary.material.map).toBeNull();

		await Promise.resolve();
		await Promise.resolve();
		expect(visual.textureState).toBe("loading");
		expect(visual.primary.material.map).toBeNull();
		resolves.get("emissive:resource:primary")?.(whiteTexture);
		await Promise.resolve();
		await Promise.resolve();
		expect(visual.textureState).toBe("loading");
		expect(visual.shadowMask).toBeUndefined();
		resolves.get("mask:resource:primary")?.(whiteTexture);
		await Promise.resolve();
		await Promise.resolve();
		expect(visual.textureState).toBe("loading");
		expect(visual.primary.material.map).toBeNull();
		expect(visual.primaryEmissive).toBeUndefined();
		expect(visual.primaryBloom).toBeUndefined();
		resolves.get("bloom:resource:primary")?.(whiteTexture);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(visual.textureState).toBe("loading");
		expect(visual.primary.material.map).toBeNull();
		resolves.get("glow:resource:primary")?.(whiteTexture);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(visual.textureState).toBe("loading");
		expect(visual.primaryGlowTexture).toBeUndefined();
		resolves.get("glow-bloom:resource:primary")?.(whiteTexture);
		await vi.waitFor(() => expect(resolveBoundsFn).toBeDefined());
		expect(visual.textureState).toBe("loading");
		expect(visual.alphaBounds).toBeUndefined();
		resolveBoundsFn?.(bounds);
		await vi.waitFor(() => {
			expect(visual.textureState).toBe("ready");
		});
		expect(visual.primary.material.map).toBe(primary);
		expect(visual.alphaBounds).toBe(bounds);
		expect(visual.primaryEmissive).toBe(whiteTexture);
		expect(visual.primaryBloom).toBe(whiteTexture);
		expect(visual.primaryGlowTexture).toBe(whiteTexture);
		expect(visual.primaryGlowBloom).toBe(whiteTexture);
		expect(visual.shadowMask?.texture).toBe(whiteTexture);
		expect(visual.occlusionMask).toBe(visual.shadowMask);
		expect(visual.primaryOcclusion.material.map).toBeNull();
		const glowMesh = visual.container.children.find(
			(child): child is Mesh<import("three/webgpu").PlaneGeometry, MeshBasicMaterial> =>
				child instanceof Mesh && child.name === "MaterialGlow",
		);
		if (glowMesh === undefined) throw new Error("Missing ready Glow layer.");
		Effect.runSync(destroyTileActorFx(actor));
		expect(glowMesh.parent).toBeNull();
		primary.dispose();
	});
});
