import { Effect } from "effect";
import { CanvasTexture, LinearFilter, SRGBColorSpace } from "three/webgpu";
import { tileArtworkScale } from "~/tile-rendering/constant/tileArtworkScale";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";

export namespace updateActorProgressFx {
	export interface Props {
		readonly actor: TileActor;
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: ScenePalette;
		readonly size: number;
	}
}

/** Updates job/lifetime progress independently from the retained tile faces. */
export const updateActorProgressFx = Effect.fnUntraced(function* ({
	actor,
	frames,
	item,
	palette,
	size,
}: updateActorProgressFx.Props) {
	actor.item = item;
	const previous = actor.progressLayout;
	const progressRatio = item.progressRatio;
	if (progressRatio === undefined) {
		if (previous === null) return;
		actor.progressBar.visible = false;
		actor.progressLayout = null;
		yield* frames.invalidateFx;
		return;
	}
	const imageSize = size * tileArtworkScale;
	const inset = (imageSize * (1 - item.artworkScale)) / 2;
	const faceSize = Math.max(1, imageSize - inset * 2);
	const padding = inset + faceSize * 0.05;
	const width = imageSize - padding * 2;
	const height = Math.max(2, faceSize * 0.045);
	const x = padding;
	const y = imageSize - padding - height;
	const fillWidth = progressRatio > 0 ? width * progressRatio : 0;
	const foreground = progressRatio > 0 ? palette.accent : undefined;
	if (
		// biome-ignore lint/plugin/review-long-condition: Every field participates in equality for the cached progress drawing, including both paint colors.
		previous != null &&
		previous.x === x &&
		previous.y === y &&
		previous.width === width &&
		previous.height === height &&
		previous.fillWidth === fillWidth &&
		previous.background === palette.overlay &&
		previous.foreground === foreground
	)
		return;

	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil(width);
	canvas.height = Math.ceil(height);
	const context = canvas.getContext("2d");
	if (context === null) return yield* Effect.die(new Error("Progress canvas is unavailable."));
	context.fillStyle = `#${palette.overlay.toString(16).padStart(6, "0")}`;
	context.globalAlpha = 0.62;
	context.beginPath();
	context.roundRect(0, 0, width, height, height / 2);
	context.fill();
	if (fillWidth > 0) {
		context.fillStyle = `#${palette.accent.toString(16).padStart(6, "0")}`;
		context.globalAlpha = 0.96;
		context.beginPath();
		context.roundRect(0, 0, fillWidth, height, height / 2);
		context.fill();
	}
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	texture.generateMipmaps = false;
	texture.minFilter = texture.magFilter = LinearFilter;
	actor.progressBar.material.map?.dispose();
	actor.progressBar.material.map = texture;
	actor.progressBar.material.needsUpdate = true;
	actor.progressBar.visible = true;
	actor.progressBar.scale.set(width, height, 1);
	actor.progressBar.position.set(0, height / 2, 1);

	actor.progressLayout = {
		x,
		y,
		width,
		height,
		fillWidth,
		background: palette.overlay,
		foreground,
	};
	yield* frames.invalidateFx;
});
