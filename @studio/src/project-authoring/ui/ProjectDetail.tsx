import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { Pencil } from "lucide-react";
import type { PropsWithChildren } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { ProjectSectionHelp } from "~studio/project-authoring/ui/ProjectSectionHelp";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { ProjectSectionLink } from "~studio/project-authoring/ui/ProjectSectionLink";
import { useProjectSectionShortcuts } from "~studio/project-authoring/ui/useProjectSectionShortcuts";
import { ProjectSections } from "~studio/project-authoring/constant/ProjectSections";
import { type ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";

export const ProjectDetail = ({
	children,
	sectionId,
}: PropsWithChildren<{
	readonly sectionId: ProjectSectionId;
}>) => {
	const project = useStudioProject();
	const editActionRef = useStudioEditShortcut();
	useProjectSectionShortcuts({
		projectId: project.projectId,
	});
	const sectionTitle =
		ProjectSections.find((section) => section.id === sectionId)?.label ?? sectionId;
	return (
		<StudioSectionPage
			contentClassName="mx-auto grid w-3/4 gap-6"
			header={
				<StudioSectionNavigation
					action={
						sectionId === "translations" ? undefined : (
							<PrimaryButtonLink
								data-action={`edit project ${sectionId}`}
								ref={editActionRef}
								className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
								to="/studio/$projectId/project/form/$sectionId"
								params={{
									projectId: project.projectId,
									sectionId,
								}}
							>
								<Pencil className="size-4" />
								Edit
							</PrimaryButtonLink>
						)
					}
					leading={
						<StudioHistoryBackButton
							params={{
								projectId: project.projectId,
							}}
							to="/studio/$projectId/items/list"
						/>
					}
					title={
						<StudioSectionTitle
							section="Project"
							name={project.config.meta.title}
						/>
					}
				/>
			}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...ProjectSectionHelp[sectionId]} />}>
					{ProjectSections.map((section) => (
						<ProjectSectionLink
							destination="detail"
							key={section.id}
							projectId={project.projectId}
							section={section}
						/>
					))}
				</StudioSectionBar>
			}
		>
			{sectionId === "translations" ? null : <FormSectionDivider title={sectionTitle} />}
			{children}
		</StudioSectionPage>
	);
};
