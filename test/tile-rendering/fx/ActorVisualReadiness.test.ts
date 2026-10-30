import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
// @vitest-environment jsdom

import { Effect } from "effect";
import { RenderLayer, Texture } from "pixi.js";
import { describe, expect, it, vi } from "vitest";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import { updateTileActorFx } from "~/tile-rendering/fx/updateTileActorFx";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";

vi.mock("~/tile-rendering/fx/updateActorVisualFx", async () => {
	const { Effect: EffectModule } = await import("effect");
	return {
		updateActorVisualFx: ({
			item,
			size,
			visual,
		}: {
			readonly item: TileActorItem;
			readonly size: number;
			readonly visual: {
				item: TileActorItem;
				size: number;
			};
		}) =>
			EffectModule.sync(() => {
				visual.item = item;
				visual.size = size;
			}),
	};
});

const palette = {
	accent: 0xf05bb8,
	danger: 0,
	line: 0,
	overlay: 0,
	overlayForeground: 0xffffff,
} satisfies PixiScenePalette;

const createItem = ({
	compositeUrl,
	emissive = false,
	glow = false,
	revision = "revision:old",
	normal = false,
	surface = false,
	sourceUrl = "resource:old",
}: {
	readonly compositeUrl?: string;
	readonly emissive?: boolean;
	readonly glow?: boolean;
	readonly revision?: string;
	readonly normal?: boolean;
	readonly surface?: boolean;
	readonly sourceUrl?: string;
} = {}) =>
	({
		compositeMaterial:
			compositeUrl === undefined ? undefined : createTestArtworkMaterial(compositeUrl),
		id: "runtime:spawn",
		itemUid: "water",

		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 0,
				y: 0,
			},
		},
		ui: "simple",
		primaryAction: {
			kind: "none",
		},
		revision,
		running: false,

		artworkScale: 0.8,
		material: {
			...createTestArtworkMaterial(sourceUrl),
			definition: {
				...createTestArtworkMaterial(sourceUrl).definition,
				emissive: emissive
					? {
							artworkUid: `emissive:${sourceUrl}`,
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
							artworkUid: `glow:${sourceUrl}`,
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
							artworkUid: `normal:${sourceUrl}`,
							strength: sourceUrl === "resource:next" ? 2 : 1,
							influence: 0.6,
						}
					: undefined,
				roughness: surface
					? {
							artworkUid: `roughness:${sourceUrl}`,
							factor: 1,
						}
					: {
							factor: 0.65,
						},
			},
			emissive: emissive ? `emissive:${sourceUrl}` : undefined,
			glow: glow ? `glow:${sourceUrl}` : undefined,
			normal: normal ? `normal:${sourceUrl}` : undefined,
			roughness: surface ? `roughness:${sourceUrl}` : undefined,
		},
	}) satisfies TileActorItem;

const createControlledTextures = (
	controlledShadows = false,
	controlledNormals = false,
	controlledSurfaces = false,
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
			occlusionTextureFx: Effect.succeed(Texture.EMPTY),
			shadowTextureFx:
				controlledShadows && options?.shadow
					? Effect.promise(
							() =>
								new Promise<Texture>((resolve) => {
									resolves.set(`shadow:${url}`, resolve);
								}),
						)
					: Effect.succeed(Texture.EMPTY),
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
		acquireFn,
		acquireMaterialFn: (
			material: ArtworkMaterial,
			options?: {
				readonly shadow?: boolean;
			},
		) => {
			const url = readMediaUrlKeyFn(material.albedo);
			return {
				...acquireFn(material.albedo, options),
				emissiveTextureFx:
					material.emissive === undefined
						? undefined
						: acquireFn(material.emissive).textureFx,
				bloomTextureFx:
					material.definition.emissive === undefined
						? undefined
						: acquireFn(`bloom:${url}`).textureFx,
				glowTextureFx:
					material.glow === undefined ? undefined : acquireFn(material.glow).textureFx,
				glowBloomTextureFx:
					material.definition.glow === undefined
						? undefined
						: acquireFn(`glow-bloom:${url}`).textureFx,
				normalTextureFx:
					controlledNormals && material.normal !== undefined
						? Effect.promise(
								() =>
									new Promise<Texture>((resolve) =>
										resolves.set(`normal:${url}`, resolve),
									),
							)
						: undefined,
				surfaceTextureFx:
					controlledSurfaces && material.roughness !== undefined
						? Effect.promise(
								() =>
									new Promise<Texture>((resolve) =>
										resolves.set(`surface:${url}`, resolve),
									),
							)
						: undefined,
			};
		},
		closeFx: Effect.void,
	} satisfies TextureStore;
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
	item = createItem(),
	textures,
	glowLayer,
}: {
	readonly item?: TileActorItem;
	readonly textures: TextureStore;
	readonly glowLayer?: RenderLayer;
}) => {
	const { frames, invalidate } = createFrames();
	const foregroundLayer = new RenderLayer();
	const actor = Effect.runSync(
		createTileActorFx({
			foregroundLayer,
			glowLayer,
			frames,
			item,
			palette,
			textures,
		}),
	);
	return {
		actor,
		frames,
		invalidate,
		foregroundLayer,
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

	it("keeps the current visual renderable while a delayed incoming revision loads", async () => {
		const { resolves, textures } = createControlledTextures(false, true, true);
		const { actor, frames, foregroundLayer } = createActor({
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
		expect(oldVisual.badge.parentRenderLayer).toBe(foregroundLayer);
		expect(oldVisual.badgeBackground.parentRenderLayer).toBe(foregroundLayer);
		expect(actor.progressBar.parentRenderLayer).toBe(foregroundLayer);
		const oldTexture = new Texture();
		const nextTexture = new Texture();
		const oldNormal = new Texture();
		const nextNormal = new Texture();
		const oldSurface = new Texture();
		const nextSurface = new Texture();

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
			revision: "revision:next",
			normal: true,
			surface: true,
			sourceUrl: "resource:next",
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
		expect(oldVisual.container.destroyed).toBe(false);
		expect(oldVisual.primary.texture).toBe(oldTexture);
		expect(oldVisual.primaryNormal).toBe(oldNormal);
		expect(oldVisual.primarySurface).toBe(oldSurface);
		expect(oldVisual.item.material.definition.normal?.strength).toBe(1);
		expect(crossfadeArtworkFx).not.toHaveBeenCalled();
		const pendingVisual = actor.pendingVisual;
		expect(pendingVisual?.badge.parentRenderLayer).toBe(foregroundLayer);
		expect(pendingVisual?.badgeBackground.parentRenderLayer).toBe(foregroundLayer);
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
			expect(actor.currentVisual.primary.texture).toBe(nextTexture);
		});
		expect(actor.currentVisual.primary.texture).toBe(nextTexture);
		expect(actor.currentVisual.primaryNormal).toBe(nextNormal);
		expect(actor.currentVisual.primarySurface).toBe(nextSurface);
		expect(actor.currentVisual.item.material.definition.normal?.strength).toBe(2);
		expect(oldVisual.primaryNormal).toBe(oldNormal);
		expect(oldVisual.primarySurface).toBe(oldSurface);
		expect(crossfadeArtworkFx).toHaveBeenCalledOnce();
		expect(oldVisual.container.destroyed).toBe(false);
		crossfades[0]?.();
		expect(actor.pendingVisual).toBeNull();
		expect(oldVisual.container.destroyed).toBe(true);
		expect(oldVisual.badge.parentRenderLayer).toBeNull();
		expect(oldVisual.badgeBackground.parentRenderLayer).toBeNull();
		expect(actor.currentVisual.badge.parentRenderLayer).toBe(foregroundLayer);
		expect(publishedBeforeCancel).toHaveBeenCalledOnce();

		Effect.runSync(destroyTileActorFx(actor));
		expect(actor.currentVisual.badge.parentRenderLayer).toBeNull();
		expect(actor.currentVisual.badgeBackground.parentRenderLayer).toBeNull();
		expect(actor.progressBar.parentRenderLayer).toBeNull();
		oldTexture.destroy();
		nextTexture.destroy();
		oldNormal.destroy();
		nextNormal.destroy();
		oldSurface.destroy();
		nextSurface.destroy();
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
		resolves.get("resource:old")?.(Texture.WHITE);
		Effect.runSync(destroyTileActorFx(actor));
		resolves.get("normal:resource:old")?.(Texture.WHITE);
		resolves.get("surface:resource:old")?.(Texture.WHITE);
		resolves.get("emissive:resource:old")?.(Texture.WHITE);
		resolves.get("bloom:resource:old")?.(Texture.WHITE);
		resolves.get("glow:resource:old")?.(Texture.WHITE);
		resolves.get("glow-bloom:resource:old")?.(Texture.WHITE);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(visual.container.destroyed).toBe(true);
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
			surface: true,
		});
		const { actor, frames } = createActor({
			item: canonical,
			textures,
		});
		await vi.waitFor(() => expect(resolves.has("resource:old")).toBe(true));
		const firstOldResolveFn = resolves.get("resource:old");
		firstOldResolveFn?.(Texture.WHITE);
		const originalSurface = new Texture();
		const staleSurface = new Texture();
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
		resolves.get("resource:next")?.(Texture.WHITE);
		updateFn(canonical);
		expect(superseded?.container.destroyed).toBe(true);
		expect(actor.currentVisual).toBe(original);
		expect(actor.pendingVisual).toBeNull();
		expect(resolves.get("resource:old")).toBe(firstOldResolveFn);
		resolves.get("surface:resource:next")?.(staleSurface);
		await Promise.resolve();
		await Promise.resolve();
		expect(actor.currentVisual).toBe(original);
		expect(original.container.destroyed).toBe(false);
		expect(original.primarySurface).toBe(originalSurface);
		expect(superseded?.primarySurface).toBeUndefined();
		Effect.runSync(destroyTileActorFx(actor));
		originalSurface.destroy();
		staleSurface.destroy();
	});

	it("waits for emission, Glow, bloom and shared shadows before publishing the complete artwork revision", async () => {
		const { resolves, textures } = createControlledTextures(true);
		const glowLayer = new RenderLayer();
		const { actor } = createActor({
			glowLayer,
			item: createItem({
				compositeUrl: "resource:composite",
				sourceUrl: "resource:primary",
				emissive: true,
				glow: true,
			}),
			textures,
		});
		const visual = actor.currentVisual;
		const primary = new Texture();
		const composite = new Texture();

		await vi.waitFor(() => {
			expect(resolves.has("resource:primary")).toBe(true);
			expect(resolves.has("resource:composite")).toBe(true);
			expect(resolves.has("emissive:resource:primary")).toBe(true);
			expect(resolves.has("bloom:resource:primary")).toBe(true);
			expect(resolves.has("glow:resource:primary")).toBe(true);
			expect(resolves.has("glow-bloom:resource:primary")).toBe(true);
		});
		resolves.get("resource:primary")?.(primary);
		await Promise.resolve();
		await Promise.resolve();
		expect(visual.textureState).toBe("loading");
		expect(visual.primary.texture).toBe(Texture.EMPTY);
		expect(visual.composite.texture).toBe(Texture.EMPTY);

		resolves.get("resource:composite")?.(composite);
		await Promise.resolve();
		await Promise.resolve();
		expect(visual.textureState).toBe("loading");
		expect(visual.primary.texture).toBe(Texture.EMPTY);
		resolves.get("emissive:resource:primary")?.(Texture.WHITE);
		await Promise.resolve();
		await Promise.resolve();
		expect(visual.textureState).toBe("loading");
		expect(visual.primaryShadow.texture).toBe(Texture.EMPTY);
		resolves.get("shadow:resource:primary")?.(Texture.WHITE);
		resolves.get("shadow:resource:composite")?.(Texture.WHITE);
		await Promise.resolve();
		await Promise.resolve();
		expect(visual.textureState).toBe("loading");
		expect(visual.primary.texture).toBe(Texture.EMPTY);
		expect(visual.primaryEmissive).toBeUndefined();
		expect(visual.primaryBloom).toBeUndefined();
		resolves.get("bloom:resource:primary")?.(Texture.WHITE);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(visual.textureState).toBe("loading");
		expect(visual.primary.texture).toBe(Texture.EMPTY);
		resolves.get("glow:resource:primary")?.(Texture.WHITE);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(visual.textureState).toBe("loading");
		expect(visual.primaryGlowTexture).toBeUndefined();
		resolves.get("glow-bloom:resource:primary")?.(Texture.WHITE);
		await vi.waitFor(() => {
			expect(visual.textureState).toBe("ready");
		});
		expect(visual.primary.texture).toBe(primary);
		expect(visual.composite.texture).toBe(composite);
		expect(visual.primaryEmissive).toBe(Texture.WHITE);
		expect(visual.primaryBloom).toBe(Texture.WHITE);
		expect(visual.primaryGlowTexture).toBe(Texture.WHITE);
		expect(visual.primaryGlowBloom).toBe(Texture.WHITE);
		const glow = visual.item.material.definition.glow;
		const glowOwner = visual.primaryGlow;
		const glowMesh = visual.container.children.find(({ label }) => label === "MaterialGlow");
		if (glow === undefined || glowOwner === undefined || glowMesh === undefined)
			throw new Error("Missing ready Glow layer.");
		expect(glowMesh.parentRenderLayer).toBe(glowLayer);
		visual.size = 80;
		visual.primary.width = visual.primary.height = visual.size / 2;
		const glowInput = {
			texture: visual.primaryGlowTexture,
			bloom: visual.primaryGlowBloom,
			size: visual.size,
			maxBrightness: 1,
		};
		Effect.runSync(
			glowOwner.updateFx({
				...glowInput,
				glow: {
					...glow,
					offset: {
						x: 0,
						y: 0,
					},
				},
			}),
		);
		const originalPosition = {
			x: glowMesh.x,
			y: glowMesh.y,
		};
		Effect.runSync(
			glowOwner.updateFx({
				...glowInput,
				glow: {
					...glow,
					offset: {
						x: 100,
						y: -100,
					},
				},
			}),
		);
		expect(glowMesh.x - originalPosition.x).toBe(visual.size);
		expect(glowMesh.y - originalPosition.y).toBe(-visual.size);

		Effect.runSync(destroyTileActorFx(actor));
		expect(glowMesh.destroyed).toBe(true);
		expect(glowMesh.parentRenderLayer).toBeNull();
		glowLayer.destroy();
		primary.destroy();
		composite.destroy();
	});
});
