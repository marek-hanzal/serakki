import { GameClock } from "~/game-time/constant/GameClock";
import type { z } from "zod";
import { AtmospherePreview } from "~studio/atmosphere-authoring/ui/AtmospherePreview";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { AtmospherePhaseSchema } from "~/atmosphere/schema/AtmospherePhaseSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FactList } from "~studio/studio-control/ui/FactList";

export const AtmospherePhaseDetail = ({
	phase,
	lighting,
}: {
	readonly phase: z.infer<typeof AtmospherePhaseSchema>;
	readonly lighting: AtmosphereLightingSchema.Type;
}) => {
	const { config } = useStudioProject();
	const { frame, timeOfDayMs, blend } = phase;
	const { background, board, items, body, fog } = frame;
	const material = config.materials.find(({ uid }) => uid === background?.materialUid);
	const allDay = lighting.phases.length === 1;
	return (
		<div
			className="grid gap-4"
			data-ui="AtmospherePhaseDetail"
		>
			<StudioRootCard>
				<FactList columns={2}>
					<Fact
						label="Phase start"
						value={allDay ? "All day" : formatGameTimeFn(timeOfDayMs)}
					/>
					{allDay ? null : (
						<Fact
							label="Transition duration"
							value={formatGameTimeFn(blend.duration * GameClock.MinuteMs)}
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
						label="Ground fog"
						value={
							fog === undefined
								? "Off"
								: `Density ${fog.density} · Height ${fog.height} cells`
						}
					/>
					<Fact
						label="Sun / Moon"
						value={body === undefined ? "Off" : `Strength ${body.strength}`}
					/>
				</FactList>
			</StudioRootCard>
			<AtmospherePreview
				time={timeOfDayMs}
				lighting={{
					...lighting,
					phases: [
						phase,
					],
				}}
			/>
		</div>
	);
};
