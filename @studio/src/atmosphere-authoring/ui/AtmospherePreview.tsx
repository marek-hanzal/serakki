import { GameClock } from "~/game-time/constant/GameClock";
import type { z } from "zod";
import { readAtmosphereTimelineSegmentFn } from "~/atmosphere/fn/readAtmosphereTimelineSegmentFn";
import type { AtmospherePhaseSchema } from "~/atmosphere/schema/AtmospherePhaseSchema";
import { useMemo } from "react";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { AtmospherePreviewCanvas } from "~studio/atmosphere-authoring/ui/AtmospherePreviewCanvas";
import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { LinkButton } from "~/primitive/ui/LinkButton";

/** One bounded, stable Board sample follows the draft and the chosen clock position. */
export const AtmospherePreview = ({
	lighting,
	time,
	onTimeChangeFn,
	onPhaseOpenFn,
}: {
	readonly time: number;
	readonly lighting: AtmosphereLightingSchema.Type;
	readonly onTimeChangeFn?: (time: number) => void;
	readonly onPhaseOpenFn?: (phaseUid: number) => void;
}) => {
	const project = useStudioProject();
	const items = useMemo(() => {
		const catalog = [
			...project.config.itemById.values(),
		].sort((a, b) => a.uid - b.uid);
		const count = Math.min(6, catalog.length);
		return Array.from(
			{
				length: count,
			},
			(_, index) => catalog[Math.floor((index * catalog.length) / count)],
		);
	}, [
		project.config.itemById,
	]);
	const validation = useMemo(
		() => AtmosphereLightingSchema.safeParse(lighting),
		[
			lighting,
		],
	);
	const { from: phase, to: nextPhase } = readAtmosphereTimelineSegmentFn(validation.data, time);
	const renderPhaseLinkFn = (phase: z.infer<typeof AtmospherePhaseSchema>) => {
		const title = phase.title.trim() || "Untitled phase";
		return (
			<LinkButton
				data-action={`open atmosphere phase ${phase.uid}`}
				className="min-w-0 truncate"
				title={title}
				onClick={() => onPhaseOpenFn?.(phase.uid)}
			>
				{title}
			</LinkButton>
		);
	};
	return (
		<section
			className="grid min-w-0 gap-3"
			data-ui="AtmospherePreview"
			data-preview-time={time}
		>
			{onTimeChangeFn === undefined ? null : (
				<StudioValueField
					as="div"
					label="Preview time"
					description="Shows the current draft at this game time. Only the Atmosphere lights the sample."
					labelSuffix={
						phase === undefined || onPhaseOpenFn === undefined ? null : (
							<span className="flex min-w-0 items-center gap-1">
								<span className="text-subtle">·</span>
								{renderPhaseLinkFn(phase)}
								{nextPhase === undefined ? null : (
									<>
										<span className="text-subtle">→</span>
										{renderPhaseLinkFn(nextPhase)}
									</>
								)}
							</span>
						)
					}
				>
					<div className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-3">
						<StudioTimeInput
							dataUi="AtmospherePreviewTime"
							title="Preview time in HH:mm"
							time={time}
							onCommitFn={onTimeChangeFn}
						/>
						<input
							type="range"
							data-ui="AtmosphereTimeScrubber"
							title="Preview time"
							className="w-full cursor-grab accent-accent active:cursor-grabbing disabled:cursor-not-allowed"
							min={0}
							max={GameClock.DayMs - GameClock.MinuteMs}
							step={GameClock.MinuteMs}
							value={Math.floor(time / GameClock.MinuteMs) * GameClock.MinuteMs}
							onChange={(event) => onTimeChangeFn(event.currentTarget.valueAsNumber)}
						/>
					</div>
				</StudioValueField>
			)}
			<AtmospherePreviewCanvas
				zoom={onTimeChangeFn === undefined ? undefined : 1.75}
				time={time}
				lighting={validation.data}
				items={items}
			/>
		</section>
	);
};
