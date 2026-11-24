import type { z } from "zod";
import { readFieldMetaFn } from "~studio/studio-control/fn/readFieldMetaFn";
import { AtmosphereOutcomeSchema } from "~/outcome/schema/AtmosphereOutcomeSchema";
import { AtmosphereSelector } from "~studio/atmosphere-authoring/ui/AtmosphereSelector";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";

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
				field={AtmosphereOutcomeSchema.shape.atmosphereUid}
			/>
			<StudioValueField
				label="Transition duration"
				// The schema owns the meaning; the duration input adds its format hint.
				description={
					<>
						{readFieldMetaFn(AtmosphereOutcomeSchema.shape.durationMs).description}{" "}
						Enter it as HH:mm, from 00:00 to 24:00.
					</>
				}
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
