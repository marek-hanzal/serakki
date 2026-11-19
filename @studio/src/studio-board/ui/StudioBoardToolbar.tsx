import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { Markdown } from "~studio/ui/ui/Markdown";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { RotateCcw, StepForward, Play, FastForward, Hand } from "lucide-react";

import { match } from "ts-pattern";
import { Tooltip } from "~studio/ui/ui/Tooltip";
import { LinkButton } from "~studio/ui/ui/LinkButton";
import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { SpaceSelector } from "~studio/space-authoring/ui/SpaceSelector";
import { useStudioBoardGameplayControlsController } from "~studio/studio-board/ui/useStudioBoardGameplayControlsController";
import { StudioSelect } from "~studio/studio-control/ui/StudioSelect";
import { GameLanguageOptions } from "~/game-language/constant/GameLanguageOptions";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { StudioBoardTimeControl } from "~studio/studio-board/ui/StudioBoardTimeControl";

interface BoardGameplayControlsProps extends useStudioBoardGameplayControlsController.Props {}

const BoardGameplayControls = ({ game, project }: BoardGameplayControlsProps) => {
	const {
		blocked,
		resetDisabled,
		tickDisabled,
		selectedMode,
		spaceUid,
		spaces,
		time,
		changeTimeFn,
		resetFn,
		changeSpaceFn,
		cycleModeFn,
		tickFn,
	} = useStudioBoardGameplayControlsController({
		game,
		project,
	});
	const mode = match(selectedMode)
		.with("default", () => ({
			icon: Play,
			label: "Default",
			description: "Run the Board at normal speed. Click to speed up.",
		}))
		.with("speed_up", () => ({
			icon: FastForward,
			label: "Speed up",
			description: "Run the Board faster. Click for Manual mode.",
		}))
		.with("manual", () => ({
			icon: Hand,
			label: "Manual",
			description: "Pause automatic updates and advance with Tick. Click for normal speed.",
		}))
		.exhaustive();
	const ModeIcon = mode.icon;
	return (
		<>
			<LinkButton
				data-action="reset studio board"
				className="mr-2 inline-flex size-9 shrink-0 items-center justify-center"
				data-ui="StudioBoardReset"
				disabled={resetDisabled}
				onClick={resetFn}
				title="Reset"
			>
				<RotateCcw className="size-4" />
			</LinkButton>
			<div
				className="mr-2 w-128 shrink-0"
				data-ui="StudioBoardSpace"
			>
				<SpaceSelector
					label="Rebuild from Space"
					density="compact"
					disabled={blocked}
					onChangeFn={changeSpaceFn}
					spaces={spaces}
					value={spaceUid}
				/>
			</div>
			<StudioBoardTimeControl
				disabled={blocked}
				time={time}
				onChangeFn={changeTimeFn}
			/>
			<Tooltip content={`${mode.label}: ${mode.description}`}>
				<LinkButton
					data-action="cycle studio board simulation mode"
					className="inline-flex size-9 shrink-0 items-center justify-center"
					data-ui="StudioBoardGameplayMode"
					disabled={blocked}
					onClick={cycleModeFn}
				>
					<ModeIcon className="size-4" />
				</LinkButton>
			</Tooltip>
			<Tooltip content="Tick: advance one step in Manual mode.">
				<span className="inline-flex shrink-0">
					<LinkButton
						data-action="advance studio board tick"
						className="inline-flex size-9 shrink-0 items-center justify-center"
						data-ui="StudioBoardManualTick"
						disabled={tickDisabled}
						onClick={tickFn}
					>
						<StepForward className="size-4" />
					</LinkButton>
				</span>
			</Tooltip>
		</>
	);
};

/** Owns navigation and gameplay controls for the ephemeral Studio Board. */
export const StudioBoardToolbar = ({
	game,
	project,
	previewLanguage,
	onPreviewLanguageChangeFn,
}: {
	readonly game?: StudioBoardGame;
	readonly project: ProjectPayloadSchema.Type;
	readonly previewLanguage: GameLanguageSchema.Type;
	readonly onPreviewLanguageChangeFn: (language: GameLanguageSchema.Type) => void;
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
			<div className="min-w-0 flex-1">
				<StudioSectionTitle section="Board" />
			</div>
			{game === undefined ? null : (
				<BoardGameplayControls
					game={game}
					project={project}
				/>
			)}
			<div
				className="ml-2 shrink-0"
				data-ui="StudioBoardPreviewLanguage"
			>
				<StudioSelect
					label="Preview language"
					size="compact"
					options={GameLanguageOptions}
					value={previewLanguage}
					onChangeFn={onPreviewLanguageChangeFn}
				/>
			</div>
			<StudioPageHelp
				content={
					<Markdown>
						{
							"**Try your saved project as a real game.** Test recipes, interactions, lighting and placement together. Playing here does not edit your project, and this test session is not saved.\n\n- `F` expands the Board across the editor window. Press it again to restore the Studio tools.\n- `Cmd+P` (`Ctrl+P` on Windows) finds Items and adds them to the Board.\n- Click the playback icon to cycle **Default → Speed up → Manual → Default**. **Default** uses normal timing; **Speed up** makes the game run faster. **Manual** pauses automatic updates; use **Tick** to advance one step at a time.\n- **Space** replaces the current Space with the selected layout. Select it again to start that layout over.\n- **Time** follows the game clock. Enter hours (**12** means **12:00**) or **HH:mm**, then press Enter or leave the input. Its menu jumps to Dawn, Noon, Dusk or Midnight. For example, enter **18** to check how your lighting looks in the evening.\n- **Reset** throws away this test session and starts again from your saved project.\n- **Preview language** changes the game text on this Board so you can check translations. It does not change your project or your Game language setting."
						}
					</Markdown>
				}
				title="Studio Board"
			/>
		</header>
	);
};
