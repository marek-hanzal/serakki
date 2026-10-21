import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { RotateCcw, StepForward } from "lucide-react";

import { LinkButton } from "~/ui/ui/LinkButton";
import type { StudioBoardGame } from "~/studio-board/type/StudioBoardGame";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { TemplateSelector } from "~/template-authoring/ui/TemplateSelector";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { SegmentedControl } from "~/ui/ui/SegmentedControl";
import { useTranslator } from "~/translation/ui/useTranslator";
import { useStudioBoardGameplayControlsController } from "~/studio-board/ui/useStudioBoardGameplayControlsController";

interface BoardGameplayControlsProps extends useStudioBoardGameplayControlsController.Props {}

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
	} = useStudioBoardGameplayControlsController({
		game,
		project,
	});
	const translator = useTranslator();
	return (
		<>
			<LinkButton
				data-action="reset studio board"
				className="mr-2 inline-flex items-center gap-2"
				data-ui="StudioBoardReset"
				disabled={resetDisabled}
				onClick={resetFn}
			>
				<RotateCcw className="size-4" />
				<Tx label="Reset" />
			</LinkButton>
			<div
				className="mr-2 w-128 shrink-0"
				data-ui="StudioBoardTemplate"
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
				dataUi="StudioBoardGameplayMode"
				onChangeFn={changeModeFn}
				optionDataUi="StudioBoardGameplayModeOption"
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
					data-action="advance studio board tick"
					className="ml-2 inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap px-3 py-1"
					data-ui="StudioBoardManualTick"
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

/** Owns navigation and gameplay controls for the ephemeral Studio Board. */
export const StudioBoardToolbar = ({
	game,
	project,
}: {
	readonly game?: StudioBoardGame;
	readonly project: ProjectPayloadSchema.Type;
}) => {
	const studioEntry = useStudioEntry();
	return (
		<header
			className="flex shrink-0 items-center gap-2"
			data-ui="StudioBoardToolbar"
		>
			<StudioHistoryBackButton
				from={studioEntry}
				params={{
					projectId: project.projectId,
				}}
				to="./items/list"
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
			<StudioPageHelp
				content={<Mx label="Studio Board help" />}
				title={<Tx label="Studio Board" />}
			/>
		</header>
	);
};
