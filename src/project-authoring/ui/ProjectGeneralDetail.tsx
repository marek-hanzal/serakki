import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ReactNode } from "react";

import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { DetailSection } from "~/item-authoring/ui/DetailSection";

import type { ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";
import { ProjectOverview } from "~/project-authoring/ui/ProjectOverview";
import { LinkButton } from "~/ui/ui/LinkButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { ProjectIdentityRenameDialog } from "~/project-authoring/ui/ProjectIdentityRenameDialog";
import { useProjectIdentityRenameController } from "~/project-authoring/ui/useProjectIdentityRenameController";
import { StudioResourceThumbnail } from "~/authoring-form/ui/StudioResourceThumbnail";

const ProjectSectionValueLink = ({
	children,
	projectId,
	sectionId,
}: {
	readonly children: ReactNode;
	readonly projectId: string;
	readonly sectionId: ProjectSectionId;
}) => {
	const studioEntry = useStudioEntry();
	return (
		<LinkButtonLink
			data-action={`open project ${sectionId}`}
			from={studioEntry}
			params={{
				projectId,
				sectionId,
			}}
			to="./project/detail/$sectionId"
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
	const { board } = project.config.meta;
	const identityRename = useProjectIdentityRenameController({
		project,
	});
	return (
		<>
			<div className="grid gap-[var(--ak-viewport-gap)]">
				<StudioRootCard dataUi="StudioProjectGeneralDetailCard">
					<DetailSection title="General">
						<DetailFacts columns={3}>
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
								label="Board"
								value={
									<ProjectSectionValueLink
										projectId={project.projectId}
										sectionId="board"
									>
										{board.width} × {board.height} ={" "}
										{board.width * board.height}
									</ProjectSectionValueLink>
								}
							/>
							<DetailFact
								label="Initial time"
								description="New games start at this game time. Loading a save keeps its saved time."
								value={formatGameTimeFn(project.config.start.time)}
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
						</DetailFacts>
					</DetailSection>
				</StudioRootCard>
				<ProjectOverview project={project} />
			</div>
			{identityRename.confirming ? (
				<ProjectIdentityRenameDialog
					controller={identityRename}
					project={project}
				/>
			) : null}
		</>
	);
};
