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

const updateProgressBarFx = Effect.fnUntraced(function* ({
	actor,
	palette,
	size,
}: {
	readonly actor: PixiTileActor;
	readonly palette: PixiScenePalette;
	readonly size: number;
}) {
	const progressRatio = actor.item.progressRatio;
	actor.progressBar.clear();
	actor.progressBar.visible = progressRatio !== undefined;
	if (progressRatio === undefined) return;
	const inset = (size * (1 - actor.item.artworkScale)) / 2;
	const faceSize = Math.max(1, size - inset * 2);
	const padding = inset + faceSize * 0.05;
	const width = size - padding * 2;
	const height = Math.max(2, faceSize * 0.045);
	const x = padding;
	const y = size - padding - height;
	const radius = height / 2;
	actor.progressBar.roundRect(x, y, width, height, radius).fill({
		alpha: 0.62,
		color: palette.overlay,
	});
	if (progressRatio <= 0) return;
	actor.progressBar.roundRect(x, y, width * progressRatio, height, radius).fill({
		alpha: 0.96,
		color: palette.accent,
	});
});

/** Updates job/lifetime progress independently from the retained tile faces. */
export const updateActorProgressFx = Effect.fnUntraced(function* ({
	actor,
	frames,
	item,
	palette,
	size,
}: updateActorProgressFx.Props) {
	actor.item = item;
	yield* updateProgressBarFx({
		actor,
		palette,
		size,
	});
	yield* frames.invalidateFx;
});
