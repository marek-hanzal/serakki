import { StudioSectionTitle } from "~/authoring-shell/ui/StudioSectionTitle";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Pencil } from "lucide-react";
import type { PropsWithChildren } from "react";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { ProjectSectionHelp } from "~/project-authoring/ui/ProjectSectionHelp";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { useStudioEditShortcut } from "~/authoring-shell/ui/useStudioEditShortcut";
import { ProjectSectionLink } from "~/project-authoring/ui/ProjectSectionLink";
import { useProjectSectionShortcuts } from "~/project-authoring/ui/useProjectSectionShortcuts";
import { ProjectSections } from "~/project-authoring/constant/ProjectSections";
import { type ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

export const ProjectDetail = ({
	children,
	sectionId,
}: PropsWithChildren<{
	readonly sectionId: ProjectSectionId;
}>) => {
	const studioEntry = useStudioEntry();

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
								from={studioEntry}
								ref={editActionRef}
								className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
								to="./project/form/$sectionId"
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
							from={studioEntry}
							params={{
								projectId: project.projectId,
							}}
							to="./items/list"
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
			{sectionId === "translations" ? null : (
				<StudioFormSectionDivider title={sectionTitle} />
			)}
			{children}
		</StudioSectionPage>
	);
};
