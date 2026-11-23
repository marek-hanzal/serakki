import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { readStudioFieldErrorFn } from "~studio/studio-control/fn/readStudioFieldErrorFn";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { useProjectFormSession } from "~studio/project-authoring/ui/useProjectFormSession";

export const ProjectGeneralSection = () => {
	const { form } = useProjectFormSession();
	return (
		<>
			<StudioFormCard>
				<div className="grid grid-cols-2 gap-4">
					<form.AppField name="title">
						{(field) => <field.TextField label="Title" />}
					</form.AppField>
					<form.AppField name="id">
						{(field) => (
							<field.TextField
								label="Project ID"
								description="Saved games belong to this ID. Changing it makes existing saves see a different game."
							/>
						)}
					</form.AppField>
				</div>
				<div className="grid grid-cols-2 gap-4">
					<form.AppField name="defaultSpaceSize.width">
						{(field) => (
							<field.NumberField
								label="Default Space width"
								min={1}
								max={SizeSchema.shape.width.maxValue ?? undefined}
							/>
						)}
					</form.AppField>
					<form.AppField name="defaultSpaceSize.height">
						{(field) => (
							<field.NumberField
								label="Default Space height"
								min={1}
								max={SizeSchema.shape.height.maxValue ?? undefined}
							/>
						)}
					</form.AppField>
				</div>
				<div className="grid grid-cols-2 gap-4">
					<form.AppField name="start.timeOfDayMs">
						{(field) => (
							<StudioValueField
								label="Initial time"
								description="New games start at this game time. Enter 13 for 13:00, or 13:30. Loading a save keeps its saved time."
								error={readStudioFieldErrorFn(field.state.meta.errors)}
							>
								<StudioTimeInput
									time={field.state.value}
									name={field.name}
									title="Initial time"
									onChangeFn={(time) => field.handleChange(time)}
									onBlurFn={field.handleBlur}
								/>
							</StudioValueField>
						)}
					</form.AppField>
					<form.AppField name="icon">
						{(field) => (
							<field.ResourceField
								label="Preview icon"
								emptyLabel="No artwork matches this search."
								optional={true}
								resourceType="artwork"
							/>
						)}
					</form.AppField>
				</div>
			</StudioFormCard>
		</>
	);
};
