// @vitest-environment jsdom
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { Effect } from "effect";
import { type Texture } from "three/webgpu";
import { createTestTexture } from "~test/tile-rendering/support/createTestTexture";
import { vi } from "vitest";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
const ActorIds = {
	spawn: 10069,
};

const Uids = {
	water: 1025,
};

const SurfaceIds = {
	home: 9001,
};

export const whiteTexture = createTestTexture();

export const palette = {
	accent: 0xf05bb8,
	danger: 0,
	overlay: 0,
} satisfies ScenePalette;

export const createItem = ({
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

export const createControlledTextures = (
	controlledNormals: boolean,
	controlledSurfaces: boolean,
) => {
	const releases = new Map<string, ReturnType<typeof vi.fn>>();
	const resolves = new Map<string, (texture: Texture) => void>();
	const acquireFn = (source: MediaUrl) => {
		const url = readMediaUrlKeyFn(source);
		const releaseFn = vi.fn();
		releases.set(url, releaseFn);
		return {
			releaseFn,
			maskTextureFx: Effect.succeed(undefined),
			textureFx: Effect.promise(
				() =>
					new Promise<Texture>((resolve) => {
						resolves.set(url, resolve);
					}),
			),
		};
	};
	const textures = {
		acquireMaterialFn: (material: ArtworkMaterial) => {
			const url = readMediaUrlKeyFn(material.albedo);
			return {
				...acquireFn(material.albedo),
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
		releases,
		resolves,
		textures,
	};
};

export const createActor = ({
	advancedMaterials,
	item = createItem(),
	textures,
}: {
	readonly advancedMaterials?: boolean;
	readonly item?: TileActorItem;
	readonly textures: TextureStore.Materials;
}) => {
	const frames = {
		addBeforeRenderListenerFx: () => Effect.succeed(() => {}),
		closeFx: Effect.void,
		prepareFx: Effect.void,
		flushFx: Effect.void,
		invalidateFx: Effect.void,
		reportCriticalFailureFn: vi.fn(),
		scheduleAfterRenderFx: () => Effect.succeed(() => {}),
		scheduleFx: () => Effect.succeed(() => {}),
	};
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
	};
};
