import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { RotateCcw, StepForward } from "lucide-react";

import { LinkButton } from "~/ui/ui/LinkButton";
import type { EditorBoardGame } from "~/editor-board/type/EditorBoardGame";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { TemplateSelector } from "~/template-authoring/ui/TemplateSelector";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { SegmentedControl } from "~/ui/ui/SegmentedControl";
import { useTranslator } from "~/translation/ui/useTranslator";
import { useEditorBoardGameplayControlsController } from "~/editor-board/ui/useEditorBoardGameplayControlsController";

interface BoardGameplayControlsProps extends useEditorBoardGameplayControlsController.Props {}

const BoardGameplayControls = ({ game, project }: BoardGameplayControlsProps) => {
	const {
		blocked,
		resetDisabled,
		showManualTick,
		selectedMode,
		templateUid,
		templates,
		resetFn,
		changeTemplateFn,
		changeModeFn,
		tickFn,
	} = useEditorBoardGameplayControlsController({
		game,
		project,
	});
	const translator = useTranslator();
	return (
		<>
			<LinkButton
				data-action="reset editor board"
				className="mr-2 inline-flex items-center gap-2"
				data-ui="EditorBoardReset"
				disabled={resetDisabled}
				onClick={resetFn}
			>
				<RotateCcw className="size-4" />
				<Tx label="Reset" />
			</LinkButton>
			<div
				className="mr-2 w-128 shrink-0"
				data-ui="EditorBoardTemplate"
			>
				<TemplateSelector
					density="compact"
					disabled={blocked}
					onChangeFn={changeTemplateFn}
					templates={templates}
					value={templateUid}
				/>
			</div>
			<SegmentedControl
				dataUi="EditorBoardGameplayMode"
				onChangeFn={changeModeFn}
				optionDataUi="EditorBoardGameplayModeOption"
				options={[
					{
						label: translator.textFn("Default"),
						value: "default",
					},
					{
						label: translator.textFn("Speed up"),
						value: "speed_up",
					},
					{
						label: translator.textFn("Manual"),
						value: "manual",
					},
				]}
				pending={blocked}
				size="compact"
				value={selectedMode}
			/>
			{showManualTick ? (
				<LinkButton
					data-action="advance editor board tick"
					className="ml-2 inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap px-3 py-1"
					data-ui="EditorBoardManualTick"
					disabled={blocked}
					onClick={tickFn}
				>
					<StepForward className="size-4" />
					<Tx label="Tick" />
				</LinkButton>
			) : null}
		</>
	);
};

/** Owns navigation and gameplay controls for the ephemeral Editor Board. */
export const EditorBoardToolbar = ({
	game,
	project,
}: {
	readonly game?: EditorBoardGame;
	readonly project: ProjectPayloadSchema.Type;
}) => {
	const studioEntry = useStudioEntry();
	return (
		<header
			className="flex shrink-0 items-center gap-2"
			data-ui="EditorBoardToolbar"
		>
			<EditorHistoryBackButton
				from={studioEntry}
				params={{
					projectId: project.projectId,
				}}
				to="./editor/items/list"
			/>
			<h1 className="min-w-0 flex-1 truncate text-xl font-semibold">
				<Tx label="Board" />
			</h1>
			{game === undefined ? null : (
				<BoardGameplayControls
					game={game}
					project={project}
				/>
			)}
			<EditorPageHelp
				content={<Mx label="Editor Board help" />}
				title={<Tx label="Editor Board" />}
			/>
		</header>
	);
};
