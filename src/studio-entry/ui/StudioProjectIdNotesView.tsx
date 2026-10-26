import { Markdown } from "~/ui/ui/Markdown";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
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
							content={
								<Markdown>
									{
										"Keep ideas, reminders and decisions in **Markdown**.\n\nA note may link to several Items or Resources. Their Notes tabs show the same shared note, already filtered for that entry.\n\nRemoving a link keeps the note. Deleting a note removes it everywhere. Notes travel with the Studio project but are left out of built game folders.\n"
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
					title={<h1 className="text-xl font-semibold">Notes</h1>}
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
