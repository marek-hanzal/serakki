import { StudioSectionTitle } from "~/authoring-shell/ui/StudioSectionTitle";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useProjectSectionShortcuts } from "~/project-authoring/ui/useProjectSectionShortcuts";
import type { PropsWithChildren } from "react";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useProjectFormNavigation } from "~/project-authoring/ui/useProjectFormNavigation";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { ProjectFormProvider } from "~/project-authoring/ui/ProjectFormProvider";
import { ProjectSectionLink } from "~/project-authoring/ui/ProjectSectionLink";
import { ProjectSections } from "~/project-authoring/constant/ProjectSections";
import { type ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";
import { useProjectFormController } from "~/project-authoring/ui/useProjectFormController";
import { ProjectSectionHelp } from "~/project-authoring/ui/ProjectSectionHelp";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

export const ProjectFormSession = ({
	children,
	sectionId,
}: PropsWithChildren<{
	readonly sectionId: ProjectSectionId;
}>) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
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
	const sectionTitle =
		ProjectSections.find((section) => section.id === sectionId)?.label ?? sectionId;
	return (
		<ProjectFormProvider value={controller}>
			<section
				className="h-full min-h-0"
				data-ui="StudioProjectForm"
				data-ui-project-section={sectionId}
				ref={controller.rootRef}
			>
				<StudioFormSectionPage
					confirmation={controller.confirmation}
					discardFn={discardFn}
					error={controller.error}
					leading={
						<StudioHistoryBackButton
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
						<StudioSectionBar
							help={<StudioPageHelp {...ProjectSectionHelp[sectionId]} />}
						>
							{ProjectSections.map((candidate) => (
								<ProjectSectionLink
									destination="form"
									key={candidate.id}
									projectId={project.projectId}
									section={candidate}
								/>
							))}
						</StudioSectionBar>
					}
					title={
						<StudioSectionTitle
							section="Project"
							name={project.config.meta.title}
						/>
					}
				>
					<StudioFormSectionDivider title={sectionTitle} />
					{children}
				</StudioFormSectionPage>
			</section>
		</ProjectFormProvider>
	);
};
