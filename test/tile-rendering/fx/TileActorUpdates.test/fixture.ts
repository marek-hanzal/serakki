import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { Effect } from "effect";
import { RenderLayer, Texture } from "pixi.js";
import { vi } from "vitest";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import { updateTileActorFx } from "~/tile-rendering/fx/updateTileActorFx";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";

export const palette: PixiScenePalette = {
	accent: 0xff00ff,
	danger: 0,
	foreground: 0,
	gridA: 0,
	gridB: 0,
	line: 0,
	overlay: 0,
	overlayForeground: 0xffffff,
	success: 0,
	surface: 0,
};
export const createItemFn = (artworkScale: number): TileActorItem => ({
	artworkScale,
	id: "runtime:tile",
	itemUid: "tile",

	location: {
		scope: "board",
		space: 0,
		position: {
			x: 0,
			y: 0,
		},
	},
	ui: "simple",
	primaryAction: {
		kind: "none",
	},
	revision: "revision:tile",
	running: false,

	material: createTestArtworkMaterial("resource:tile"),
});
export const createHarnessFn = (
	item: TileActorItem,
	onCrossfadeFn: (completeFn: () => void) => void = (completeFn) => completeFn(),
	textureFxFn: (url: string) => Effect.Effect<Texture> = () => Effect.succeed(Texture.WHITE),
) => {
	const effectLayers = {
		multiply: new RenderLayer(),
		screen: new RenderLayer(),
	};
	const occlusionLayer = new RenderLayer();
	const animateFx = vi.fn(() => Effect.void);
	const animator = {
		animateFx,
		cancelActorFx: () => Effect.void,
		cancelChannelFx: () => Effect.void,
		cancelFx: () => Effect.void,
		isChannelActiveFx: () => Effect.succeed(false),
		setFx: () => Effect.void,
		closeFx: Effect.void,
	} satisfies ActorAnimator;
	const invalidateFn = vi.fn();
	const frames = {
		addBeforeRenderListenerFx: () => Effect.succeed(() => {}),
		closeFx: Effect.void,
		flushFx: Effect.void,
		invalidateFx: Effect.sync(invalidateFn),
		reportCriticalFailureFn: vi.fn(),
		scheduleAfterRenderFx: () => Effect.succeed(() => {}),
		scheduleFx: () => Effect.succeed(() => {}),
	};
	const acquireFn = (source: MediaUrl) => ({
		releaseFn: () => {},
		textureFx: textureFxFn(readMediaUrlKeyFn(source)),
		shadowTextureFx: Effect.succeed(Texture.WHITE),
		occlusionTextureFx: Effect.succeed(Texture.WHITE),
	});
	const textures = {
		acquireFn,
		acquireMaterialFn: (material: ArtworkMaterial) => acquireFn(material.albedo),
		closeFx: Effect.void,
	};
	const actor = Effect.runSync(
		createTileActorFx({
			effectLayers,
			occlusionLayer,
			frames,
			item,
			palette,
			textures,
		}),
	);
	const updateFn = (
		nextItem: TileActorItem,
		size: number,
		nextPalette: PixiScenePalette = palette,
	) =>
		Effect.runSync(
			updateTileActorFx({
				animator,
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
		effectLayers,
		occlusionLayer,
		animateFx,
		invalidateFn,
		updateFn,
	};
};
