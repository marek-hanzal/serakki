import { Effect } from "effect";
import { CanvasTexture, LinearFilter, SRGBColorSpace } from "three/webgpu";
import { updateActorArtworkLayoutFx } from "~/tile-rendering/fx/updateActorArtworkLayoutFx";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";

export namespace updateActorVisualFx {
	export interface Props {
		readonly item: TileActorItem;
		readonly palette: ScenePalette;
		readonly size: number;
		readonly visual: ActorVisual;
	}
}

/** Bitmap badges change only with count/palette/size; they are native camera-facing meshes. */
export const updateActorVisualFx = Effect.fnUntraced(function* ({
	item,
	palette,
	size,
	visual,
}: updateActorVisualFx.Props) {
	visual.item = item;
	visual.size = size;
	const previousArtwork = visual.artworkLayout;
	const artwork = yield* updateActorArtworkLayoutFx(visual);
	const artworkChanged = previousArtwork !== artwork;
	const { inset, size: faceSize } = artwork;
	if (item.badgeCount === undefined || item.badgeCount < 2) {
		const changed = visual.badgeLayout !== null;
		visual.badge.visible = false;
		visual.badgeLayout = null;
		return artworkChanged || changed;
	}
	const label = `x${item.badgeCount > 99 ? "99+" : item.badgeCount}`;
	const previous = visual.badgeLayout;
	if (
		previous?.label === label &&
		previous.faceSize === faceSize &&
		previous.background === palette.overlay &&
		previous.foreground === palette.overlayForeground
	)
		return artworkChanged;
	const fontSize = Math.max(18, Math.min(36, faceSize * 0.28));
	const canvas = document.createElement("canvas");
	const context = canvas.getContext("2d");
	if (context === null) return yield* Effect.die(new Error("Badge canvas is unavailable."));
	context.font = `700 ${fontSize}px Inter, ui-sans-serif, system-ui, sans-serif`;
	const padding = Math.max(4, faceSize * 0.055);
	canvas.width = Math.ceil(context.measureText(label).width + padding * 2);
	canvas.height = Math.ceil(fontSize * 1.3);
	context.font = `700 ${fontSize}px Inter, ui-sans-serif, system-ui, sans-serif`;
	context.fillStyle = `#${palette.overlay.toString(16).padStart(6, "0")}`;
	context.globalAlpha = 0.86;
	context.beginPath();
	context.roundRect(0, 0, canvas.width, canvas.height, canvas.height / 2);
	context.fill();
	context.globalAlpha = 1;
	context.fillStyle = `#${palette.overlayForeground.toString(16).padStart(6, "0")}`;
	context.textBaseline = "middle";
	context.fillText(label, padding, canvas.height / 2);
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	texture.generateMipmaps = false;
	texture.minFilter = texture.magFilter = LinearFilter;
	visual.badge.material.map?.dispose();
	visual.badge.material.map = texture;
	visual.badge.material.needsUpdate = true;
	visual.badge.visible = true;
	visual.badge.scale.set(canvas.width, canvas.height, 1);
	visual.badgeLayout = {
		label,
		inset,
		faceSize,
		background: palette.overlay,
		foreground: palette.overlayForeground,
	};
	yield* updateActorArtworkLayoutFx(visual);
	return true;
});
