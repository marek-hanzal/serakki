import { createClientOnlyFn } from "@tanstack/react-start";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ProjectExport } from "~/project-authoring/ui/ProjectExport";
import { Tx } from "~/translation/ui/Tx";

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
					title={
						<h1 className="text-xl font-semibold">
							<Tx label="Export" />
						</h1>
					}
				/>
			}
		>
			<ProjectExport />
		</StudioSectionPage>
	);
});
