import type { EditorBoardModeSchema } from "~/editor-board/schema/EditorBoardModeSchema";
import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useAtomValue } from "@effect/atom-react";
import { RotateCcw, StepForward } from "lucide-react";
import { Effect } from "effect";

import { applyBoardTemplateFx } from "~/board-template/fx/applyBoardTemplateFx";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import { EditorBoardManualModeAtom } from "~/editor-board/atom/EditorBoardManualModeAtom";

import { LinkButton } from "~/ui/ui/LinkButton";
import type { EditorBoardGame } from "~/editor-board/type/EditorBoardGame";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import { useRuntimeSelector } from "~/game-presentation/ui/useRuntimeSelector";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { TemplateSelector } from "~/template-authoring/ui/TemplateSelector";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { SegmentedControl } from "~/ui/ui/SegmentedControl";
import { useTranslator } from "~/translation/ui/useTranslator";

const readCurrentTemplateUidFn = (runtime: RuntimeSchema.Type) =>
	runtime.templateUidBySpace[runtime.currentSpace] ?? "";

const BoardGameplayControls = ({
	game,
	project,
}: {
	readonly game: EditorBoardGame;
	readonly project: ProjectPayloadSchema.Type;
}) => {
	const owner = useAtomValue(EditorBoardGameResourceOwnerAtom);
	const manual = useAtomValue(EditorBoardManualModeAtom);
	const cheats = useCheatsModel(game);
	const templateUid = useRuntimeSelector(game, readCurrentTemplateUidFn);
	const translator = useTranslator();
	let selectedMode: EditorBoardModeSchema.Type;
	if (manual) selectedMode = "manual";
	else if (cheats.speedUpGameplay) selectedMode = "speed_up";
	else selectedMode = "default";
	return (
		<>
			<LinkButton
				data-action="reset editor board"
				className="mr-2 inline-flex items-center gap-2"
				data-ui="EditorBoardReset"
				disabled={cheats.blocked || owner === undefined}
				onClick={() => {
					if (owner !== undefined) cheats.requestExitFn(owner.resetFx(project, game));
				}}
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
					disabled={cheats.blocked}
					onChangeFn={(templateUid) =>
						cheats.requestExitFn(
							game
								.runFx(
									applyBoardTemplateFx({
										templateUid,
										space: game.getSnapshotFn().currentSpace,
									}),
								)
								.pipe(Effect.asVoid),
						)
					}
					templates={game.config.templates ?? []}
					value={templateUid}
				/>
			</div>
			<SegmentedControl
				dataUi="EditorBoardGameplayMode"
				onChangeFn={(mode) => {
					if (owner !== undefined) cheats.requestExitFn(owner.setModeFx(mode));
				}}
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
				pending={cheats.blocked}
				size="compact"
				value={selectedMode}
			/>
			{manual && owner !== undefined ? (
				<LinkButton
					data-action="advance editor board tick"
					className="ml-2 inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap px-3 py-1"
					data-ui="EditorBoardManualTick"
					disabled={cheats.blocked}
					onClick={() =>
						cheats.requestExitFn(
							owner
								.runCommandsFx(project, [
									{
										id: "ui-tick",
										type: "tick",
										data: {
											elapsedMs: 100,
										},
									},
								])
								.pipe(Effect.asVoid),
						)
					}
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
