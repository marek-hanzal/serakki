import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { Fact } from "~studio/studio-control/ui/Fact";
import { InfoTooltip } from "~studio/studio-control/ui/InfoTooltip";
import { FactList } from "~studio/studio-control/ui/FactList";

import { ProjectOverview } from "~studio/project-authoring/ui/ProjectOverview";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { ProjectIdDialogForm } from "~studio/project-authoring/ui/ProjectIdDialogForm";
import { useProjectIdentityRenameController } from "~studio/project-authoring/ui/useProjectIdentityRenameController";
import { StudioResourceThumbnail } from "~studio/authoring-form/ui/StudioResourceThumbnail";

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
						<Fact
							label="Title"
							value={project.config.meta.title}
						/>
						<Fact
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
						<Fact
							label="Default Space size"
							value={`${defaultSpaceSize.width} × ${defaultSpaceSize.height} = ${defaultSpaceSize.width * defaultSpaceSize.height}`}
						/>
						<Fact
							label="Initial time"
							labelSuffix={
								<InfoTooltip content="New games start at this game time. Loading a save keeps its saved time." />
							}
							value={formatGameTimeFn(project.config.start.timeOfDayMs)}
						/>
						<Fact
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
				/>
			) : null}
		</>
	);
};
