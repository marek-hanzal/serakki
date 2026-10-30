import type { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioBooleanToggleGroup } from "~/studio-control/ui/StudioBooleanToggleGroup";

/** The same moving-front controls serve authored cycles and explicit environment transitions. */
export const AtmosphereSweepFields = ({
	value,
	onChangeFn,
}: {
	readonly value: AtmosphereSweepSchema.Type;
	readonly onChangeFn: (value: AtmosphereSweepSchema.Type) => void;
}) => (
	<div
		className="grid gap-4"
		data-ui="AtmosphereSweepFields"
	>
		<StudioBooleanToggleGroup
			options={[
				{
					value: "spatial transition",
					label: "Travel across the Board",
					selected: value.angle !== null,
					description:
						"Changes each tile and its Items as a soft front passes. Disable for a simultaneous transition.",
					onChangeFn: (enabled) =>
						onChangeFn({
							...value,
							angle: enabled ? 18 : null,
						}),
				},
			]}
		/>
		{value.angle === null ? null : (
			<>
				<StudioNumberControl
					label="Travel angle (degrees)"
					description="0 travels left to right, 90 top to bottom. Intermediate angles create a diagonal front."
					value={value.angle}
					min={0}
					max={360}
					step={1}
					onChangeFn={(angle) =>
						onChangeFn({
							...value,
							angle,
						})
					}
				/>
				<StudioNumberControl
					label="Front width"
					description="Fraction of the Board occupied by the soft color transition."
					value={value.softness}
					min={0.05}
					max={1}
					step={0.05}
					onChangeFn={(softness) =>
						onChangeFn({
							...value,
							softness,
						})
					}
				/>
				<StudioNumberControl
					label="Front irregularity"
					description="Bends the front into smooth uneven shapes. Zero keeps the diagonal straight."
					value={value.irregularity}
					min={0}
					max={0.5}
					step={0.01}
					onChangeFn={(irregularity) =>
						onChangeFn({
							...value,
							irregularity,
						})
					}
				/>
			</>
		)}
	</div>
);
