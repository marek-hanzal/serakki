import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { Markdown } from "~/primitive/ui/Markdown";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { ProjectNotes } from "~studio/project-note/ui/ProjectNotes";
import { useProjectNotes } from "~studio/project-note/ui/useProjectNotes";

export const StudioProjectIdNotesView = createClientOnlyFn(() => {
	const entry = useStudioEntry();
	const project = useStudioProject();
	const collection = useProjectNotes(project.projectId);
	return (
		<StudioSectionPage
			contentMode="viewport"
			contentClassName="px-6"
			header={
				<StudioSectionNavigation
					action={
						<StudioPageHelp
							content={
								<Markdown>
									{
										"Write reminders and design ideas. You can use **Markdown** for headings, lists and links.\n\nA Note can be attached to several Items, images or audio files. It is the same Note in each place, so edits appear wherever it is attached.\n\nRemoving an attachment keeps the Note. Deleting the Note removes it everywhere. Notes stay in Studio; players do not see them in the built game."
									}
								</Markdown>
							}
							title="Notes"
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
					title={<StudioSectionTitle section="Notes" />}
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
