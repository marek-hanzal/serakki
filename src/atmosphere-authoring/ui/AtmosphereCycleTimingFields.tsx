import type { AtmosphereCycleTimingSchema } from "~/atmosphere/schema/AtmosphereCycleTimingSchema";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioTimeInput } from "~/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";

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
		description="Enter game hours (13) or HH:mm (13:30). Windows follow Midnight, Dawn, Noon and Dusk around the clock, may cross 00:00 and must end before the next phase starts."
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
							className="grid grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)] items-start gap-4"
						>
							<h3 className="pt-5 font-semibold">{label}</h3>
							<StudioValueField label="Starts at (HH:mm)">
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
							<StudioValueField label="Duration (HH:mm)">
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
