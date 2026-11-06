import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { Effect } from "effect";
import type { Texture } from "three/webgpu";
import {
	createTestTexture,
	createTestShadowMask,
} from "~test/tile-rendering/support/createTestTexture";
const whiteTexture = createTestTexture();
import { vi } from "vitest";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import { updateTileActorFx } from "~/tile-rendering/fx/updateTileActorFx";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";

export const palette: ScenePalette = {
	accent: 0xff00ff,
	danger: 0,
	line: 0,
	overlay: 0,
	overlayForeground: 0xffffff,
};
export const createItemFn = (artworkScale: number): TileActorItem => ({
	artworkScale,
	id: "runtime:tile",
	itemUid: "tile",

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

	shortcutAvailable: false,
	running: false,

	material: createTestArtworkMaterial("resource:tile"),
});
export const createHarnessFn = (
	item: TileActorItem,
	onCrossfadeFn: (completeFn: () => void) => void = (completeFn) => completeFn(),
	textureFxFn: (url: string) => Effect.Effect<Texture> = () => Effect.succeed(whiteTexture),
) => {
	const invalidateFn = vi.fn();
	const frames = {
		addBeforeRenderListenerFx: () => Effect.succeed(() => {}),
		closeFx: Effect.void,
		prepareFx: Effect.void,
		flushFx: Effect.void,
		invalidateFx: Effect.sync(invalidateFn),
		reportCriticalFailureFn: vi.fn(),
		scheduleAfterRenderFx: () => Effect.succeed(() => {}),
		scheduleFx: () => Effect.succeed(() => {}),
	};
	const acquireFn = (source: MediaUrl) => ({
		releaseFn: () => {},
		textureFx: textureFxFn(readMediaUrlKeyFn(source)),
		shadowTextureFx: Effect.succeed(createTestShadowMask(whiteTexture)),
		occlusionTextureFx: Effect.succeed(createTestShadowMask(whiteTexture)),
	});
	const textures = {
		acquireMaterialFn: (material: ArtworkMaterial) => ({
			...acquireFn(material.albedo),
			normalTextureFx:
				material.normal === undefined
					? undefined
					: textureFxFn(readMediaUrlKeyFn(material.normal)),
		}),
		closeFx: Effect.void,
	};
	const actor = Effect.runSync(
		createTileActorFx({
			frames,
			item,
			palette,
			textures,
		}),
	);
	const updateFn = (nextItem: TileActorItem, size: number, nextPalette: ScenePalette = palette) =>
		Effect.runSync(
			updateTileActorFx({
				crossfadeArtworkFx: ({ onCompleteFn }) =>
					Effect.sync(() => onCrossfadeFn(onCompleteFn)),
				actor,
				frames,
				item: nextItem,
				palette: nextPalette,
				size,
				textures,
			}),
		);
	return {
		actor,
		invalidateFn,
		updateFn,
	};
};
