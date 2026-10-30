import { Effect } from "effect";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import { updateArtworkEffectFx } from "~/tile-rendering/fx/updateArtworkEffectFx";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";

export namespace updateActorVisualFx {
	export interface Props {
		readonly item: TileActorItem;
		readonly palette: PixiScenePalette;
		readonly size: number;
		readonly visual: ActorVisual;
	}
}

const layeredArtworkToFaceRatio = 0.75;
const formatTileBadgeLabelFn = (count: number) => `x${count > 99 ? "99+" : String(count)}`;

/** Applies one complete logical face revision to one private visual slot. */
export const updateActorVisualFx = Effect.fnUntraced(function* ({
	item,
	palette,
	size,
	visual,
}: updateActorVisualFx.Props) {
	visual.item = item;
	visual.size = size;
	const inset = (size * (1 - item.artworkScale)) / 2;
	const faceSize = Math.max(1, size - inset * 2);
	const artworkSize =
		item.compositeMaterial === undefined ? faceSize : faceSize * layeredArtworkToFaceRatio;
	const secondaryInset = inset + faceSize - artworkSize;
	const artwork = visual.artworkLayout;
	const artworkChanged =
		artwork === undefined ||
		artwork.inset !== inset ||
		artwork.size !== artworkSize ||
		artwork.secondaryInset !== secondaryInset;
	if (artworkChanged) {
		visual.primary.x = inset;
		visual.primary.y = inset;
		visual.primary.width = artworkSize;
		visual.primary.height = artworkSize;
		visual.composite.x = secondaryInset;
		visual.composite.y = secondaryInset;
		visual.composite.width = artworkSize;
		visual.composite.height = artworkSize;
		visual.artworkLayout = {
			inset,
			size: artworkSize,
			secondaryInset,
		};
	}
	const occlusionColor = Number.parseInt(
		(item.lighting?.occlusionColor ?? DefaultItemLighting.occlusionColor).slice(1),
		16,
	);
	const occlusionChanged = visual.primaryOcclusion.tint !== occlusionColor;
	visual.primaryOcclusion.tint = visual.compositeOcclusion.tint = occlusionColor;
	visual.primaryOcclusion.visible = occlusionColor !== 0xffffff;
	visual.compositeOcclusion.visible =
		occlusionColor !== 0xffffff && item.compositeMaterial !== undefined;

	let effectChanged = false;
	if (visual.effectSprite !== undefined && item.effect !== undefined) {
		const effect = visual.effectLayout;
		const effectSize = size * item.effect.scale;
		effectChanged =
			effect === undefined ||
			effect.center !== size / 2 ||
			effect.size !== effectSize ||
			effect.offsetX !== item.effect.offsetX ||
			effect.offsetY !== item.effect.offsetY ||
			effect.color !== item.effect.color ||
			effect.intensity !== item.effect.intensity ||
			effect.blend !== item.effect.blend;
		if (effectChanged) {
			yield* updateArtworkEffectFx({
				effect: item.effect,
				size,
				sprite: visual.effectSprite,
			});
			visual.effectLayout = {
				center: size / 2,
				size: effectSize,
				offsetX: item.effect.offsetX,
				offsetY: item.effect.offsetY,
				color: item.effect.color,
				intensity: item.effect.intensity,
				blend: item.effect.blend,
			};
		}
	}

	const badge = visual.badgeLayout;
	if (item.badgeCount === undefined || item.badgeCount < 2) {
		const badgeChanged = badge !== null;
		if (badgeChanged) {
			visual.badge.text = "";
			visual.badge.visible = false;
			visual.badgeBackground.visible = false;
			visual.badgeLayout = null;
		}
		return artworkChanged || effectChanged || occlusionChanged || badgeChanged;
	}
	const label = formatTileBadgeLabelFn(item.badgeCount);
	const badgeChanged =
		badge == null ||
		badge.label !== label ||
		badge.inset !== inset ||
		badge.faceSize !== faceSize ||
		badge.background !== palette.overlay ||
		badge.foreground !== palette.overlayForeground;
	if (!badgeChanged) return artworkChanged || effectChanged || occlusionChanged;

	visual.badge.style.fontSize = Math.max(18, Math.min(36, faceSize * 0.28));
	visual.badge.style.fill = palette.overlayForeground;
	visual.badge.text = label;
	visual.badge.visible = true;
	visual.badgeBackground.visible = true;
	const badgePaddingX = Math.max(4, faceSize * 0.055);
	const badgePaddingY = Math.max(2, faceSize * 0.02);
	const badgeWidth = visual.badge.width + badgePaddingX * 2;
	const badgeHeight = visual.badge.height + badgePaddingY * 2;
	const badgeX = inset + faceSize - faceSize * 0.05 - badgeWidth;
	const badgeY = inset + faceSize * 0.05;
	visual.badge.x = badgeX + badgePaddingX;
	visual.badge.y = badgeY + badgePaddingY;
	visual.badgeBackground
		.clear()
		.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, badgeHeight / 2)
		.fill({
			alpha: 0.86,
			color: palette.overlay,
		});
	visual.badgeLayout = {
		label,
		inset,
		faceSize,
		background: palette.overlay,
		foreground: palette.overlayForeground,
	};
	return true;
});
