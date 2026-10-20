import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { useTranslator } from "~/translation/ui/useTranslator";
import { EditorRootCard } from "~/authoring-shell/ui/EditorRootCard";
import { EditorSearchCombobox } from "~/editor-control/ui/EditorSearchCombobox";

import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { EditorValueField } from "~/editor-control/ui/EditorValueField";
import { useProjectBoardDetailController } from "~/project-authoring/ui/useProjectBoardDetailController";

interface ProjectBoardDetailProps extends useProjectBoardDetailController.Props {}

export const ProjectBoardDetail = ({ project, initialSpace }: ProjectBoardDetailProps) => {
	const studioEntry = useStudioEntry();

	const translator = useTranslator();
	const { selectedSpace, options, template, width, height, selectSpaceFn } =
		useProjectBoardDetailController({
			project,
			initialSpace,
		});
	return (
		<div className="grid gap-6">
			<EditorRootCard
				dataUi="EditorProjectSpaceDetailCard"
				className="grid-cols-2 items-start gap-4"
			>
				<EditorSearchCombobox
					displaySelectedLabel
					emptyLabel={translator.textFn("No configured Space matches this search.")}
					label={translator.textFn("Space")}
					options={options}
					renderPreviewFn={() => null}
					value={String(selectedSpace)}
					onChangeFn={selectSpaceFn}
				/>
				<EditorValueField
					as="div"
					label={translator.textFn("Template")}
				>
					{template === undefined ? (
						<p className="flex min-h-[var(--ak-control-min-height)] items-center text-muted">
							{translator.textFn("No template selected")}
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
								{template.width * template.height} · {template.board.length}{" "}
								{translator.textFn("Items")}
							</p>
						</div>
					)}
				</EditorValueField>
			</EditorRootCard>
			<EditorRootCard dataUi="EditorProjectSpacePreviewCard">
				<BoardGrid
					cells={template?.board ?? []}
					height={height}
					width={width}
					items={project.config.itemById}
					mode="detail"
					projectId={project.projectId}
				/>
			</EditorRootCard>
		</div>
	);
};
