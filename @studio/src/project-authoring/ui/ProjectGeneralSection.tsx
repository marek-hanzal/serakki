import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { ResourceReferenceControl } from "~studio/authoring-form/ui/ResourceReferenceControl";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { MetaSchema } from "~/game-config/schema/MetaSchema";
import { StartSchema } from "~/game-start/schema/StartSchema";
import { readFieldMetaFn } from "~studio/studio-control/fn/readFieldMetaFn";
import type { ProjectFormSchema } from "~studio/project-authoring/schema/ProjectFormSchema";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { useProjectFormSession } from "~studio/project-authoring/ui/useProjectFormSession";

/** A typed size above its schema maximum stops at that maximum; a blank stays invalid. */
const readBoundedSizeFn = (value: number, max: number | null) =>
	max === null || Number.isNaN(value) ? value : Math.min(value, max);

export const ProjectGeneralSection = () => {
	const { value, editFn, validationIssues } = useProjectFormSession();
	const errorFn = (...path: ReadonlyArray<PropertyKey>) =>
		readStudioFormValidationErrorFn(validationIssues, ...path);
	const editSizeFn = (change: Partial<ProjectFormSchema.Type["defaultSpaceSize"]>) =>
		editFn({
			defaultSpaceSize: {
				...value.defaultSpaceSize,
				...change,
			},
		});
	return (
		<StudioRootCard dataUi="StudioFormCard">
			<div className="grid grid-cols-2 gap-4">
				<StudioTextControl
					autoComplete="off"
					label="Title"
					name="title"
					value={value.title}
					error={errorFn("title")}
					onChangeFn={(title) =>
						editFn({
							title,
						})
					}
				/>
				<StudioTextControl
					autoComplete="off"
					label="Project ID"
					name="id"
					field={MetaSchema.shape.id}
					value={value.id}
					error={errorFn("id")}
					onChangeFn={(id) =>
						editFn({
							id,
						})
					}
				/>
			</div>
			<div className="grid grid-cols-2 gap-4">
				<StudioNumberControl
					label="Default Space width"
					name="defaultSpaceSize.width"
					field={SizeSchema.shape.width}
					value={value.defaultSpaceSize.width}
					error={errorFn("defaultSpaceSize", "width")}
					onChangeFn={(width) =>
						editSizeFn({
							width: readBoundedSizeFn(width, SizeSchema.shape.width.maxValue),
						})
					}
				/>
				<StudioNumberControl
					label="Default Space height"
					name="defaultSpaceSize.height"
					field={SizeSchema.shape.height}
					value={value.defaultSpaceSize.height}
					error={errorFn("defaultSpaceSize", "height")}
					onChangeFn={(height) =>
						editSizeFn({
							height: readBoundedSizeFn(height, SizeSchema.shape.height.maxValue),
						})
					}
				/>
			</div>
			<div className="grid grid-cols-2 gap-4">
				<StudioValueField
					label="Initial time"
					// The schema owns the meaning; the clock input adds its format hint.
					description={
						<>
							{readFieldMetaFn(StartSchema.shape.timeOfDayMs).description} Enter 13
							for 13:00, or 13:30.
						</>
					}
					error={errorFn("start", "timeOfDayMs")}
				>
					<StudioTimeInput
						time={value.start.timeOfDayMs}
						name="start.timeOfDayMs"
						title="Initial time"
						onChangeFn={(timeOfDayMs) =>
							editFn({
								start: {
									...value.start,
									timeOfDayMs,
								},
							})
						}
					/>
				</StudioValueField>
				<ResourceReferenceControl
					label="Preview icon"
					emptyLabel="No artwork matches this search."
					optional
					resourceType="artwork"
					value={value.icon}
					error={errorFn("icon")}
					onChangeFn={(icon) =>
						editFn({
							icon,
						})
					}
				/>
			</div>
		</StudioRootCard>
	);
};
