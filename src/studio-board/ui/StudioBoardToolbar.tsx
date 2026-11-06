import { StudioSectionTitle } from "~/authoring-shell/ui/StudioSectionTitle";
import { Markdown } from "~/ui/ui/Markdown";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { RotateCcw, StepForward, Play, FastForward, Hand } from "lucide-react";

import { LinkButton } from "~/ui/ui/LinkButton";
import type { StudioBoardGame } from "~/studio-board/type/StudioBoardGame";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { SpaceSelector } from "~/space-authoring/ui/SpaceSelector";
import { useStudioBoardGameplayControlsController } from "~/studio-board/ui/useStudioBoardGameplayControlsController";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { GameLanguageOptions } from "~/game-language/constant/GameLanguageOptions";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { StudioBoardTimeControl } from "~/studio-board/ui/StudioBoardTimeControl";

interface BoardGameplayControlsProps extends useStudioBoardGameplayControlsController.Props {}

const BoardGameplayControls = ({ game, project }: BoardGameplayControlsProps) => {
	const {
		blocked,
		resetDisabled,
		showManualTick,
		selectedMode,
		spaceUid,
		spaces,
		time,
		changeTimeFn,
		resetFn,
		changeSpaceFn,
		changeModeFn,
		tickFn,
	} = useStudioBoardGameplayControlsController({
		game,
		project,
	});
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
			<div
				className="shrink-0"
				data-ui="StudioBoardGameplayMode"
			>
				<StudioSelect
					label="Simulation mode"
					size="compact"
					disabled={blocked}
					value={selectedMode}
					onChangeFn={changeModeFn}
					options={[
						{
							label: "Default",
							value: "default",
							icon: Play,
							description: "Run the Board at normal speed.",
						},
						{
							label: "Speed up",
							value: "speed_up",
							icon: FastForward,
							description: "Run the Board faster.",
						},
						{
							label: "Manual",
							value: "manual",
							icon: Hand,
							description: "Pause automatic updates and advance with Tick.",
						},
					]}
				/>
			</div>
			{showManualTick ? (
				<LinkButton
					data-action="advance studio board tick"
					className="ml-2 inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap px-3 py-1"
					data-ui="StudioBoardManualTick"
					disabled={blocked}
					onClick={tickFn}
				>
					<StepForward className="size-4" />
					Tick
				</LinkButton>
			) : null}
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
							"**Try your saved project as a real game.** Test recipes, interactions, lighting and placement together. Playing here does not edit your project, and this test session is not saved.\n\n- `F` expands the Board across the editor window. Press it again to restore the Studio tools.\n- `Cmd+P` (`Ctrl+P` on Windows) finds Items and adds them to the Board.\n- **Default** uses normal timing; **Speed up** makes the game run faster. **Manual** pauses automatic updates; use **Tick** to advance one step at a time.\n- **Space** replaces the current Space with the selected layout. Select it again to start that layout over.\n- **Time** follows the game clock. Enter hours (**12** means **12:00**) or **HH:mm**, then press Enter or leave the input. Its menu jumps to Dawn, Noon, Dusk or Midnight. For example, enter **18** to check how your lighting looks in the evening.\n- **Reset** throws away this test session and starts again from your saved project.\n- **Preview language** changes the game text on this Board so you can check translations. It does not change your project or your Game language setting."
						}
					</Markdown>
				}
				title="Studio Board"
			/>
		</header>
	);
};
