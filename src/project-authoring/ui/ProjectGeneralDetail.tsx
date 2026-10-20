import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useTranslator } from "~/translation/ui/useTranslator";
import type { ReactNode } from "react";

import { EditorRootCard } from "~/authoring-shell/ui/EditorRootCard";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { DetailSection } from "~/item-authoring/ui/DetailSection";

import type { ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";
import { ProjectOverview } from "~/project-authoring/ui/ProjectOverview";
import { LinkButton } from "~/ui/ui/LinkButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { ProjectIdentityRenameDialog } from "~/project-authoring/ui/ProjectIdentityRenameDialog";
import { useProjectIdentityRenameController } from "~/project-authoring/ui/useProjectIdentityRenameController";
import { EditorResourceThumbnail } from "~/authoring-form/ui/EditorResourceThumbnail";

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
	const translator = useTranslator();
	const { board } = project.config.meta;
	const identityRename = useProjectIdentityRenameController({
		project,
	});
	return (
		<>
			<div className="grid gap-[var(--ak-viewport-gap)]">
				<EditorRootCard dataUi="EditorProjectGeneralDetailCard">
					<DetailSection title={translator.textFn("General")}>
						<DetailFacts columns={3}>
							<DetailFact
								label={translator.textFn("Title")}
								value={project.config.meta.title}
							/>
							<DetailFact
								label={translator.textFn("Project ID")}
								value={
									<span className="flex min-w-0 flex-wrap items-center gap-2">
										<code className="break-all">{project.projectId}</code>
										<LinkButton
											data-action="rename project"
											onClick={identityRename.openFn}
										>
											{translator.textFn("Rename")}
										</LinkButton>
									</span>
								}
							/>
							<DetailFact
								label={translator.textFn("Project runtime")}
								value={project.config.meta.runtime}
							/>
							<DetailFact
								label={translator.textFn("Board")}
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
								label={translator.textFn("Preview icon")}
								value={
									project.config.resources.icon === undefined ? (
										translator.textFn("No artwork selected")
									) : (
										<EditorResourceThumbnail
											resourceUid={project.config.resources.icon}
											size="sm"
										/>
									)
								}
							/>
						</DetailFacts>
					</DetailSection>
				</EditorRootCard>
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
