import { Effect } from "effect";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";

export namespace updateActorProgressFx {
	export interface Props {
		readonly actor: PixiTileActor;
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: PixiScenePalette;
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
		actor.progressBar.clear();
		actor.progressBar.visible = false;
		actor.progressLayout = null;
		yield* frames.invalidateFx;
		return;
	}
	const inset = (size * (1 - item.artworkScale)) / 2;
	const faceSize = Math.max(1, size - inset * 2);
	const padding = inset + faceSize * 0.05;
	const width = size - padding * 2;
	const height = Math.max(1, faceSize * 0.0225);
	const x = padding;
	const y = size - padding - height;
	const fillWidth = progressRatio > 0 ? width * progressRatio : 0;
	const foreground = progressRatio > 0 ? palette.accent : undefined;
	if (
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

	actor.progressBar.clear();
	actor.progressBar.visible = true;
	const radius = height / 2;
	actor.progressBar.roundRect(x, y, width, height, radius).fill({
		alpha: 0.62,
		color: palette.overlay,
	});
	if (progressRatio > 0) {
		actor.progressBar.roundRect(x, y, fillWidth, height, radius).fill({
			alpha: 0.96,
			color: palette.accent,
		});
	}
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
