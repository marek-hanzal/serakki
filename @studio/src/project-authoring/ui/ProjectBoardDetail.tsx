import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";

import { BoardGrid } from "~studio/board-authoring/ui/BoardGrid";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { useProjectBoardDetailController } from "~studio/project-authoring/ui/useProjectBoardDetailController";

interface ProjectBoardDetailProps extends useProjectBoardDetailController.Props {}

export const ProjectBoardDetail = ({ project, initialSpace }: ProjectBoardDetailProps) => {
	const studioEntry = useStudioEntry();

	const { selectedSpace, options, space, selectSpaceFn } = useProjectBoardDetailController({
		project,
		initialSpace,
	});
	return (
		<div className="grid gap-6">
			<StudioRootCard
				dataUi="StudioProjectSpaceDetailCard"
				className="grid-cols-2 items-start gap-4"
			>
				<StudioSearchCombobox
					displaySelectedLabel
					emptyLabel="No configured Space matches this search."
					emptyDescription="Create a Space in Game → Spaces, then return here to choose it."
					label="Space"
					options={options}
					renderPreviewFn={() => null}
					value={selectedSpace}
					onChangeFn={selectSpaceFn}
				/>
				<StudioValueField
					as="div"
					label="Space"
				>
					{space === undefined ? (
						<p className="flex min-h-[var(--ak-control-min-height)] items-center text-muted">
							No space selected
						</p>
					) : (
						<div className="flex min-h-[var(--ak-control-min-height)] items-center gap-3">
							<LinkButtonLink
								data-action={`open space ${space.uid}`}
								from={studioEntry}
								to="./spaces/$spaceUid/detail/$sectionId"
								params={{
									projectId: project.projectId,
									spaceUid: space.uid,
									sectionId: "general",
								}}
							>
								{space.title}
							</LinkButtonLink>
							<p className="text-sm text-muted">
								{space.width} × {space.height} ·{" "}
								{space.width * space.height - space.mask.length} cells ·{" "}
								{space.board.length} Items
							</p>
						</div>
					)}
				</StudioValueField>
			</StudioRootCard>
			{space === undefined ? null : (
				<StudioRootCard dataUi="StudioProjectSpacePreviewCard">
					<BoardGrid
						cells={space.board}
						height={space.height}
						width={space.width}
						mask={space.mask}
						items={project.config.itemById}
						mode="detail"
						projectId={project.projectId}
					/>
				</StudioRootCard>
			)}
		</div>
	);
};
