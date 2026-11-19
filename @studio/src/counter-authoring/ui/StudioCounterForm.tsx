import { createClientOnlyFn } from "@tanstack/react-start";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { StudioCounterSections } from "~studio/counter-authoring/ui/StudioCounterSections";
import { useStudioCounterFormController } from "~studio/counter-authoring/ui/useStudioCounterFormController";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

export const StudioCounterForm = createClientOnlyFn(
	(props: useStudioCounterFormController.Props) => {
		const project = useStudioProject();
		const studioEntry = useStudioEntry();
		const navigation = useStudioShellNavigation();
		const controller = useStudioCounterFormController(props);
		return (
			<StudioFormSectionPage
				draft={controller}
				title={
					<StudioSectionTitle
						section="Counter"
						name={props.counter?.title ?? "New"}
					/>
				}
				leading={
					<StudioHistoryBackButton
						from={studioEntry}
						to="./counters"
						params={{
							projectId: project.projectId,
						}}
					/>
				}
				secondaryNavigation={
					<StudioCounterSections
						counterUid={controller.counterUid}
						editing
						isNew={controller.isNew}
						disabled={controller.pending || controller.missing}
					/>
				}
			>
				<div
					className="grid gap-4"
					data-ui="StudioCounterForm"
				>
					<StudioTextControl
						label="Name"
						name="title"
						required
						value={controller.title}
						error={controller.titleError}
						readOnly={controller.pending || controller.missing || !navigation.enabled}
						onChangeFn={controller.setTitleFn}
					/>
				</div>
			</StudioFormSectionPage>
		);
	},
);
