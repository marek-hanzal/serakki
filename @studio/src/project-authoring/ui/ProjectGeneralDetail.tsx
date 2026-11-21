import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ReactNode } from "react";

import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { DetailFact } from "~studio/item-authoring/ui/DetailFact";
import { FactList } from "~studio/studio-control/ui/FactList";

import type { ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";
import { ProjectOverview } from "~studio/project-authoring/ui/ProjectOverview";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { ProjectIdDialogForm } from "~studio/project-authoring/ui/ProjectIdDialogForm";
import { useProjectIdentityRenameController } from "~studio/project-authoring/ui/useProjectIdentityRenameController";
import { StudioResourceThumbnail } from "~studio/authoring-form/ui/StudioResourceThumbnail";

const ProjectSectionValueLink = ({
	children,
	projectId,
	sectionId,
}: {
	readonly children: ReactNode;
	readonly projectId: string;
	readonly sectionId: ProjectSectionId;
}) => {
	return (
		<LinkButtonLink
			data-action={`open project ${sectionId}`}
			params={{
				projectId,
				sectionId,
			}}
			to="/studio/$projectId/project/detail/$sectionId"
		>
			{children}
		</LinkButtonLink>
	);
};

export const ProjectGeneralDetail = ({
	project,
}: {
	readonly project: ProjectPayloadSchema.Type;
}) => {
	const { defaultSpaceSize } = project.config.meta;
	const identityRename = useProjectIdentityRenameController({
		project,
	});
	return (
		<>
			<div className="grid gap-[var(--ak-viewport-gap)]">
				<StudioRootCard dataUi="StudioProjectGeneralDetailCard">
					<FactList columns={3}>
						<DetailFact
							label="Title"
							value={project.config.meta.title}
						/>
						<DetailFact
							label="Project ID"
							value={
								<span className="flex min-w-0 flex-wrap items-center gap-2">
									<code className="break-all">{project.projectId}</code>
									<LinkButton
										data-action="rename project"
										onClick={identityRename.openFn}
									>
										Rename
									</LinkButton>
								</span>
							}
						/>
						<DetailFact
							label="Default Space size"
							value={
								<ProjectSectionValueLink
									projectId={project.projectId}
									sectionId="general"
								>
									{defaultSpaceSize.width} × {defaultSpaceSize.height} ={" "}
									{defaultSpaceSize.width * defaultSpaceSize.height}
								</ProjectSectionValueLink>
							}
						/>
						<DetailFact
							label="Initial time"
							description="New games start at this game time. Loading a save keeps its saved time."
							value={formatGameTimeFn(project.config.start.timeOfDayMs)}
						/>
						<DetailFact
							label="Preview icon"
							value={
								project.config.resources.icon === undefined ? (
									"No artwork selected"
								) : (
									<StudioResourceThumbnail
										resourceUid={project.config.resources.icon}
										size="sm"
									/>
								)
							}
						/>
					</FactList>
				</StudioRootCard>
				<ProjectOverview project={project} />
			</div>
			{identityRename.confirming ? (
				<ProjectIdDialogForm
					error={identityRename.error}
					initialProjectId={project.projectId}
					mode="rename"
					onCancelFn={identityRename.cancelFn}
					onSubmitFn={(projectId) => void identityRename.renameFn(projectId)}
					pending={identityRename.pending}
					unchangedProjectId={project.projectId}
				/>
			) : null}
		</>
	);
};
