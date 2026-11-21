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

/** Updates Production progress independently from the retained tile faces. */
export const updateActorProgressFx = Effect.fnUntraced(function* ({
	actor,
	frames,
	item,
	palette,
	size,
}: updateActorProgressFx.Props) {
	actor.item = item;
	const previous = actor.progressLayout;
	const jobProgress = item.jobProgress;
	if (jobProgress === undefined) {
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
	const progressRatio = Math.max(0, 1 - jobProgress.remainingMs / jobProgress.durationMs);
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

	const material = actor.progressBar.material;
	const previousTexture = material.map;
	const previousImage: unknown = previousTexture?.image;
	const canvas =
		previousImage instanceof HTMLCanvasElement
			? previousImage
			: document.createElement("canvas");
	const pixelWidth = Math.ceil(width);
	const pixelHeight = Math.ceil(height);
	const reuseTexture =
		previousTexture !== null &&
		previousImage === canvas &&
		canvas.width === pixelWidth &&
		canvas.height === pixelHeight;
	const context = canvas.getContext("2d");
	if (context === null) return yield* Effect.die(new Error("Progress canvas is unavailable."));
	if (!reuseTexture) {
		// Native texture dimensions are immutable after upload. Retire storage before
		// resizing its retained canvas; ordinary progress and palette changes only repaint.
		material.map = null;
		previousTexture?.dispose();
		canvas.width = pixelWidth;
		canvas.height = pixelHeight;
	}
	context.clearRect(0, 0, canvas.width, canvas.height);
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
	// biome-ignore lint/plugin/review-if-heavy-block: Visibility, layout reuse, Canvas admission, storage retirement and paint/upload are independent lifecycle guards.
	if (reuseTexture) previousTexture.needsUpdate = true;
	else {
		const texture = new CanvasTexture(canvas);
		texture.colorSpace = SRGBColorSpace;
		texture.generateMipmaps = false;
		texture.minFilter = texture.magFilter = LinearFilter;
		material.map = texture;
		material.needsUpdate = true;
	}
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
