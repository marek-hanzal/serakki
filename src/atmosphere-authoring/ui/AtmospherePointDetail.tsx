import { AtmospherePreview } from "~/atmosphere-authoring/ui/AtmospherePreview";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmosphereTimelineFrameSchema } from "~/atmosphere/schema/AtmosphereTimelineFrameSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";

export const AtmospherePointDetail = ({
	point,
	lighting,
}: {
	readonly point: AtmosphereTimelineFrameSchema.Type;
	readonly lighting: AtmosphereLightingSchema.Type;
}) => {
	const { config } = useStudioProject();
	const { frame, time, blend } = point;
	const { background, board, items, body, fog } = frame;
	const material = config.materials.find(({ uid }) => uid === background?.materialUid);
	const allDay = lighting.frames.length === 1;
	return (
		<div
			className="grid gap-4"
			data-ui="AtmospherePointDetail"
		>
			<StudioRootCard>
				<FactList columns={2}>
					<Fact
						label="Point time"
						value={allDay ? "All day" : formatGameTimeFn(time)}
					/>
					{allDay ? null : (
						<Fact
							label="Transition duration"
							value={formatGameTimeFn(blend.duration)}
						/>
					)}
					{allDay || blend.duration === 0 || blend.angle === null ? null : (
						<Fact
							label="Travelling front"
							value={`${blend.angle}° · Irregularity ${blend.irregularity}`}
						/>
					)}
					<Fact
						label="Brightness limit"
						value={frame.maxBrightness}
					/>
					<Fact
						label="Bloom"
						value={frame.bloom}
					/>
					<Fact
						label="Saturation"
						value={frame.saturation}
					/>
					<Fact
						label="Board AO"
						value={frame.boardOcclusionColor ?? "#FFFFFF"}
					/>
					<Fact
						label="Board ambient"
						value={`${board.color ?? "#FFFFFF"} · ${board.intensity}`}
					/>
					<Fact
						label="Item ambient"
						value={`${items.color ?? "#FFFFFF"} · ${items.intensity}`}
					/>
					<Fact
						label="Background"
						value={
							background?.visible
								? (material?.title ?? background.color ?? "#000000")
								: "Off"
						}
					/>
					<Fact
						label="Ground mist"
						value={
							fog === undefined
								? "Off"
								: `Density ${fog.density} · Height ${fog.height} cells`
						}
					/>
					<Fact
						label="Sun / Moon"
						value={
							body === undefined
								? "Off"
								: `${body.angle}° · Strength ${body.strength}`
						}
					/>
				</FactList>
			</StudioRootCard>
			<AtmospherePreview
				time={time}
				lighting={{
					...lighting,
					frames: [
						point,
					],
				}}
			/>
		</div>
	);
};
