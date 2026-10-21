import { createClientOnlyFn } from "@tanstack/react-start";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { ProjectNotes } from "~/project-note/ui/ProjectNotes";
import { useProjectNotes } from "~/project-note/ui/useProjectNotes";

export const StudioProjectIdNotesView = createClientOnlyFn(() => {
	const entry = useStudioEntry();
	const project = useStudioProject();
	const collection = useProjectNotes(project.projectId);
	return (
		<StudioSectionPage
			contentMode="viewport"
			header={
				<StudioSectionNavigation
					action={
						<StudioPageHelp
							content={<Mx label="Notes help" />}
							title={<Tx label="Notes" />}
						/>
					}
					leading={
						<StudioHistoryBackButton
							params={{
								projectId: project.projectId,
							}}
							from={entry}
							to="./items/list"
						/>
					}
					title={
						<h1 className="text-xl font-semibold">
							<Tx label="Notes" />
						</h1>
					}
				/>
			}
		>
			<ProjectNotes
				defaultResourceUids={[]}
				collection={collection}
				notes={collection.notes}
				defaultItemUids={[]}
			/>
		</StudioSectionPage>
	);
});
