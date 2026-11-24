import { GameClock } from "~/game-time/constant/GameClock";
import type { z } from "zod";
import { useMemo } from "react";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { AtmospherePreviewCanvas } from "~studio/atmosphere-authoring/ui/AtmospherePreviewCanvas";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";

type SpacePreviewValue = Pick<
	z.infer<typeof SpaceSchema>,
	"width" | "height" | "mask" | "board" | "atmosphereUid"
>;

/** Authored base visuals at noon, without a Worker, simulation, gestures or saved-game state. */
export const SpacePreview = ({ space }: { readonly space: SpacePreviewValue }) => {
	const project = useStudioProject();
	const lighting = project.config.atmospheres.find(
		({ uid }) => uid === space.atmosphereUid,
	)?.lighting;
	const geometry = useMemo(
		() => ({
			width: space.width,
			height: space.height,
			mask: space.mask,
			// Draft guides and stranded Items stay editable but have no physical preview cell.
			board: space.board.filter((position) =>
				isSpaceCellFn({
					geometry: space,
					position,
				}),
			),
		}),
		[
			space.width,
			space.height,
			space.mask,
			space.board,
		],
	);
	const validSize = SizeSchema.safeParse({
		width: space.width,
		height: space.height,
	}).success;
	return (
		<figure
			className="grid min-w-0 content-start gap-3"
			data-ui="SpacePreview"
		>
			<figcaption className="flex items-center justify-between text-sm font-semibold">
				<span>Space preview</span>
				<span className="font-normal tabular-nums text-muted">
					{formatGameTimeFn(12 * GameClock.HourMs)}
				</span>
			</figcaption>
			<AtmospherePreviewCanvas
				lighting={validSize ? lighting : undefined}
				time={12 * GameClock.HourMs}
				space={geometry}
			/>
		</figure>
	);
};
