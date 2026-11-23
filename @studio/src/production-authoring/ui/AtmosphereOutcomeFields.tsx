import type { z } from "zod";
import type { AtmosphereOutcomeSchema } from "~/outcome/schema/AtmosphereOutcomeSchema";
import { AtmosphereSelector } from "~studio/atmosphere-authoring/ui/AtmosphereSelector";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { Markdown } from "~/primitive/ui/Markdown";

export const AtmosphereOutcomeFields = ({
	path,
	value,
	onChangeFn,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly value: z.infer<typeof AtmosphereOutcomeSchema>;
	readonly onChangeFn: (value: z.infer<typeof AtmosphereOutcomeSchema>) => void;
}) => {
	const project = useStudioProject();
	const { issues } = useFormValidation(path);
	const durationError = readStudioFormValidationErrorFn(issues, "durationMs");
	return (
		<div
			className="grid gap-4"
			data-ui="AtmosphereOutcomeFields"
		>
			<AtmosphereSelector
				atmospheres={project.config.atmospheres}
				value={value.atmosphereUid}
				error={readStudioFormValidationErrorFn(issues, "atmosphereUid")}
				onChangeFn={(atmosphereUid) =>
					onChangeFn({
						...value,
						atmosphereUid,
					})
				}
				description={
					<Markdown>
						Select the Atmosphere for the operation's captured origin room. Other rooms
						stay independent. Reapplying the selected target preserves progress. A new
						target first completes the previous selection, which can cause a visible
						jump. Reset clears the selection; leaving and saving retain it.
					</Markdown>
				}
			/>
			<StudioValueField
				label="Transition duration"
				description="Game time in HH:mm, from 00:00 to 24:00. The front always travels from left to right. Use 00:00 for an instant change."
				error={durationError}
			>
				<StudioTimeInput
					dataUi="AtmosphereOutcomeDuration"
					kind="duration"
					title="Transition duration"
					time={value.durationMs}
					invalid={durationError !== undefined}
					onChangeFn={(durationMs) =>
						onChangeFn({
							...value,
							durationMs,
						})
					}
				/>
			</StudioValueField>
		</div>
	);
};
