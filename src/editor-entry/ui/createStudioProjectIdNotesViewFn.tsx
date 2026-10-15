import { match } from "ts-pattern";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { ProjectNotes } from "~/project-note/ui/ProjectNotes";
import { useProjectNotes } from "~/project-note/ui/useProjectNotes";

export const createStudioProjectIdNotesViewFn = (
	routeId:
		| "/desktop/studio/$projectId/notes"
		| "/my/studio/$projectId/notes"
		| "/editor-demo/studio/$projectId/notes",
) => {
	return {
		component: () => {
			const project = useEditorProject();
			const collection = useProjectNotes(project.projectId);
			return (
				<EditorSectionPage
					contentMode="viewport"
					header={
						<EditorSectionNavigation
							action={
								<EditorPageHelp
									content={<Mx label="Notes help" />}
									title={<Tx label="Notes" />}
								/>
							}
							leading={
								<EditorHistoryBackButton
									params={{
										projectId: project.projectId,
									}}
									to={match(routeId)
										.with(
											"/my/studio/$projectId/notes",
											() =>
												"/my/studio/$projectId/editor/items/list" as const,
										)
										.with(
											"/editor-demo/studio/$projectId/notes",
											() =>
												"/editor-demo/studio/$projectId/editor/items/list" as const,
										)
										.otherwise(
											() =>
												"/desktop/studio/$projectId/editor/items/list" as const,
										)}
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
				</EditorSectionPage>
			);
		},
	};
};
