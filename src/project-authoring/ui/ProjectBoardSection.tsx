import { StudioTimeInput } from "~/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { AuthoredSpaceSchema } from "~/space/schema/AuthoredSpaceSchema";
import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { useProjectBoardController } from "~/project-authoring/ui/useProjectBoardController";
import { TemplateSelector } from "~/template-authoring/ui/TemplateSelector";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { Status } from "~/ui/ui/Status";
import { PanelsTopLeft } from "lucide-react";
import { useProjectFormSession } from "~/project-authoring/ui/useProjectFormSession";

interface ProjectBoardSectionProps extends useProjectBoardController.Props {}

export const ProjectBoardSection = (props: ProjectBoardSectionProps) => {
	const { form } = useProjectFormSession();
	const {
		selectedSpace,
		templateUid,
		template,
		templates,
		error,
		selectSpaceFn,
		assignTemplateFn,
		changeCellsFn,
	} = useProjectBoardController(props);
	return (
		<div
			className="grid gap-6"
			data-ui="ProjectBoardSection"
		>
			<form.AppField name="start.time">
				{(field) => (
					<StudioValueField
						label="Initial time"
						description="Enter game hours (13) or HH:mm (13:30). Applies to a new game only."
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
			<div className="grid grid-cols-2 items-start gap-4">
				<StudioNumberControl
					label="Space"
					min={0}
					max={AuthoredSpaceSchema.maxValue ?? undefined}
					value={selectedSpace}
					onChangeFn={selectSpaceFn}
				/>
				<TemplateSelector
					templates={templates}
					value={templateUid ?? ""}
					error={error}
					onChangeFn={assignTemplateFn}
				/>
			</div>
			{template === undefined ? (
				<Status
					icon={PanelsTopLeft}
					variant="flat"
					title="No template selected"
					description="Select a template for this Space. Unassigned spaces start empty."
				/>
			) : (
				<BoardGrid
					key={template.uid}
					cells={template.board}
					height={template.height}
					width={template.width}
					mode="edit"
					onCellsChangeFn={changeCellsFn}
				/>
			)}
		</div>
	);
};
