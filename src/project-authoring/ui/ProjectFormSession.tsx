import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { useProjectSectionShortcuts } from "~/project-authoring/ui/useProjectSectionShortcuts";
import type { PropsWithChildren } from "react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useProjectFormNavigation } from "~/project-authoring/ui/useProjectFormNavigation";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { EditorFormSectionPage } from "~/editor-control/ui/EditorFormSectionPage";
import { ProjectFormProvider } from "~/project-authoring/ui/ProjectFormProvider";
import { ProjectSectionLink } from "~/project-authoring/ui/ProjectSectionLink";
import { ProjectSections } from "~/project-authoring/constant/ProjectSections";
import { type ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";
import { useProjectFormController } from "~/project-authoring/ui/useProjectFormController";
import { ProjectSectionHelp } from "~/project-authoring/ui/ProjectSectionHelp";

export const ProjectFormSession = ({
	children,
	sectionId,
}: PropsWithChildren<{
	readonly sectionId: ProjectSectionId;
}>) => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	useProjectSectionShortcuts({
		projectId: project.projectId,
		destination: "form",
	});
	const { canActFn, onInvalidDestinationFn, onSavedFn, discardFn } = useProjectFormNavigation({
		projectId: project.projectId,
		sectionId,
	});
	const controller = useProjectFormController({
		canActFn,
		onInvalidDestinationFn,
		onSavedFn,
	});
	return (
		<ProjectFormProvider value={controller}>
			<section
				className="h-full min-h-0"
				data-ui="EditorProjectForm"
				data-ui-project-section={sectionId}
				ref={controller.rootRef}
			>
				<EditorFormSectionPage
					confirmation={controller.confirmation}
					discardFn={discardFn}
					error={controller.error}
					leading={
						<EditorHistoryBackButton
							from={studioEntry}
							params={{
								projectId: project.projectId,
								sectionId,
							}}
							to="./project/detail/$sectionId"
						/>
					}
					rootCard={false}
					saveEnabled={controller.isDirty}
					saveFn={controller.saveFn}
					saving={controller.isSaving}
					secondaryNavigation={
						<EditorSectionBar
							help={<EditorPageHelp {...ProjectSectionHelp[sectionId]} />}
						>
							{ProjectSections.map((candidate) => (
								<ProjectSectionLink
									destination="form"
									key={candidate.id}
									projectId={project.projectId}
									section={candidate}
								/>
							))}
						</EditorSectionBar>
					}
					title={
						<h1 className="truncate text-xl font-semibold">
							{project.config.meta.title}
						</h1>
					}
				>
					{children}
				</EditorFormSectionPage>
			</section>
		</ProjectFormProvider>
	);
};
