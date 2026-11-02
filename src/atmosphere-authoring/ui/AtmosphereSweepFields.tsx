import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { MoveRight, CircleOff } from "lucide-react";

/** Cycle bands share direction and irregularity; each phase owns its width in Timing. */
export const AtmosphereSweepFields = ({
	value,
	onChangeFn,
}: {
	readonly value: Extract<
		AtmosphereLightingSchema.Type,
		{
			type: "cycle";
		}
	>["sweep"];
	readonly onChangeFn: (
		value: Extract<
			AtmosphereLightingSchema.Type,
			{
				type: "cycle";
			}
		>["sweep"],
	) => void;
}) => (
	<div
		className="grid gap-4"
		data-ui="AtmosphereSweepFields"
	>
		<StudioChoiceControl
			label="Travel across the Board"
			value={value.angle === null ? "disabled" : "enabled"}
			onChangeFn={(choice) =>
				onChangeFn({
					...value,
					angle: choice === "enabled" ? (value.angle ?? 18) : null,
				})
			}
			options={[
				{
					value: "enabled",
					label: "Enabled",
					icon: MoveRight,
					description:
						"Change tiles and Items gradually as a soft front travels across the Board.",
				},
				{
					value: "disabled",
					label: "Disabled",
					icon: CircleOff,
					description: "Change the whole Board simultaneously.",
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
