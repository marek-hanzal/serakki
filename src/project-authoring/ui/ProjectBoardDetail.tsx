import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";

import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { useProjectBoardDetailController } from "~/project-authoring/ui/useProjectBoardDetailController";

interface ProjectBoardDetailProps extends useProjectBoardDetailController.Props {}

export const ProjectBoardDetail = ({ project, initialSpace }: ProjectBoardDetailProps) => {
	const studioEntry = useStudioEntry();

	const { selectedSpace, options, template, width, height, selectSpaceFn } =
		useProjectBoardDetailController({
			project,
			initialSpace,
		});
	return (
		<div className="grid gap-6">
			<StudioRootCard dataUi="StudioProjectTimeDetailCard">
				<StudioValueField
					as="div"
					label="Initial time"
				>
					{String(Math.floor(project.config.start.time / 60)).padStart(2, "0")}:
					{String(Math.floor(project.config.start.time % 60)).padStart(2, "0")}
				</StudioValueField>
			</StudioRootCard>
			<StudioRootCard
				dataUi="StudioProjectSpaceDetailCard"
				className="grid-cols-2 items-start gap-4"
			>
				<StudioSearchCombobox
					displaySelectedLabel
					emptyLabel="No configured Space matches this search."
					label="Space"
					options={options}
					renderPreviewFn={() => null}
					value={String(selectedSpace)}
					onChangeFn={selectSpaceFn}
				/>
				<StudioValueField
					as="div"
					label="Template"
				>
					{template === undefined ? (
						<p className="flex min-h-[var(--ak-control-min-height)] items-center text-muted">
							No template selected
						</p>
					) : (
						<div className="flex min-h-[var(--ak-control-min-height)] items-center gap-3">
							<LinkButtonLink
								data-action={`open template ${template.uid}`}
								from={studioEntry}
								to="./templates/$templateUid/detail/$sectionId"
								params={{
									projectId: project.projectId,
									templateUid: template.uid,
									sectionId: "general",
								}}
							>
								{template.title}
							</LinkButtonLink>
							<p className="text-sm text-muted">
								{template.width} × {template.height} ={" "}
								{template.width * template.height} · {template.board.length} Items
							</p>
						</div>
					)}
				</StudioValueField>
			</StudioRootCard>
			<StudioRootCard dataUi="StudioProjectSpacePreviewCard">
				<BoardGrid
					cells={template?.board ?? []}
					height={height}
					width={width}
					items={project.config.itemById}
					mode="detail"
					projectId={project.projectId}
				/>
			</StudioRootCard>
		</div>
	);
};
