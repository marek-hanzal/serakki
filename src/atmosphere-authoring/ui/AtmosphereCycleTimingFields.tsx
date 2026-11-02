import type { AtmosphereCycleTimingSchema } from "~/atmosphere/schema/AtmosphereCycleTimingSchema";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioTimeInput } from "~/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";

const phases = [
	{
		key: "midnight",
		label: "Midnight",
	},
	{
		key: "dawn",
		label: "Dawn",
	},
	{
		key: "noon",
		label: "Noon",
	},
	{
		key: "dusk",
		label: "Dusk",
	},
] as const;

/** Hours are an authoring projection; each window persists canonical game minutes. */
export const AtmosphereCycleTimingFields = ({
	value,
	onChangeFn,
}: {
	readonly value: AtmosphereCycleTimingSchema.Type;
	readonly onChangeFn: (timing: AtmosphereCycleTimingSchema.Type) => void;
}) => (
	<StudioFormSection
		title="Cycle timing"
		description="Choose the start, complete passage duration and independent band width of Midnight, Dawn, Noon and Dusk. Each band enters and fully leaves within its phase. Windows follow that order around the game clock, can pass through 00:00, and must finish before the next phase starts. Start times and durations also define time-fact Rules that select this Atmosphere. Band width and the travelling front affect appearance only."
	>
		<StudioFormCard>
			<div
				className="grid gap-6"
				data-ui="AtmosphereCycleTimingFields"
			>
				{phases.map(({ key, label }) => {
					const phase = value[key];
					return (
						<div
							key={key}
							className="grid grid-cols-[8rem_repeat(3,minmax(0,1fr))] items-start gap-4"
						>
							<h3 className="pt-5 font-semibold">{label}</h3>
							<StudioValueField
								label="Starts at (HH:mm)"
								description={`When ${label.toLowerCase()} begins on the game clock. Enter 13 for 13:00, or include hours and minutes, such as 13:30.`}
							>
								<StudioTimeInput
									time={phase.time}
									name={`atmosphere-${key}-time`}
									title={`${label} start`}
									onChangeFn={(time) =>
										onChangeFn({
											...value,
											[key]: {
												...phase,
												time,
											},
										})
									}
								/>
							</StudioValueField>
							<StudioNumberControl
								label="Band width"
								description={`Only the ${label.toLowerCase()} travelling band: 1 spans the Board, 0.5 is half as wide. The complete passage still takes the configured duration. Uniform lighting ignores width.`}
								value={phase.width}
								min={0.05}
								max={1}
								step={0.05}
								onChangeFn={(width) =>
									onChangeFn({
										...value,
										[key]: {
											...phase,
											width,
										},
									})
								}
							/>
							<StudioValueField
								label="Duration (HH:mm)"
								description={`How long the ${label.toLowerCase()} phase lasts in game time. 01:30 means one and a half game hours. Leave a gap before the next phase starts.`}
							>
								<StudioTimeInput
									time={phase.duration}
									name={`atmosphere-${key}-duration`}
									title={`${label} duration`}
									onChangeFn={(duration) =>
										onChangeFn({
											...value,
											[key]: {
												...phase,
												duration,
											},
										})
									}
								/>
							</StudioValueField>
						</div>
					);
				})}
			</div>
		</StudioFormCard>
	</StudioFormSection>
);
