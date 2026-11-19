import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { ProjectExport } from "~studio/project-authoring/ui/ProjectExport";

export const StudioProjectIdExportView = createClientOnlyFn(() => {
	const project = useStudioProject();
	const entry = useStudioEntry();
	return (
		<StudioSectionPage
			contentMode="viewport"
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							from={entry}
							to="./items/list"
							params={{
								projectId: project.projectId,
							}}
						/>
					}
					title={<StudioSectionTitle section="Export" />}
				/>
			}
		>
			<ProjectExport />
		</StudioSectionPage>
	);
});
