import type { EditorBoardModeSchema } from "~/editor-board/schema/EditorBoardModeSchema";
import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { use, useLayoutEffect, useMemo } from "react";
import { EditorBoardGameAtom } from "~/editor-board/atom/EditorBoardGameAtom";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorShellNavigation } from "~/authoring-shell/ui/EditorShell";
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
	const registry = use(RegistryContext);
	const router = useRouter();
	const studioEntry = useStudioEntry();
	const navigation = useEditorShellNavigation();
	const visit = useMemo(
		() => ({
			active: false,
		}),
		[
			game,
			project,
			router,
			studioEntry,
			navigation.enabled,
		],
	);
	useLayoutEffect(() => {
		visit.active = true;
		return () => {
			visit.active = false;
		};
	}, [
		visit,
	]);
	const canActFn = () => {
		if (!visit.active || !navigation.enabled || !navigation.canNavigateFn()) return false;
		if (registry.get(EditorProjectAtom(project.projectId)) !== project) return false;
		const state = registry.get(EditorBoardGameAtom);
		return (
			state.type === "ready" &&
			state.resource.game === game &&
			router
				.matchRoutes(router.state.location)
				.some(
					(match) =>
						match.routeId === resolvePath(studioEntry, "./board", "preserve") &&
						"projectId" in match.params &&
						match.params.projectId === project.projectId,
				)
		);
	};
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
				disabled={!navigation.enabled || cheats.blocked || owner === undefined}
				onClick={() => {
					if (canActFn() && owner !== undefined)
						cheats.requestExitFn(owner.resetFx(project, game));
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
					disabled={!navigation.enabled || cheats.blocked}
					onChangeFn={(templateUid) => {
						if (!canActFn()) return;
						cheats.requestExitFn(
							game
								.runFx(
									applyBoardTemplateFx({
										templateUid,
										space: game.getSnapshotFn().currentSpace,
									}),
								)
								.pipe(Effect.asVoid),
						);
					}}
					templates={game.config.templates ?? []}
					value={templateUid}
				/>
			</div>
			<SegmentedControl
				dataUi="EditorBoardGameplayMode"
				onChangeFn={(mode) => {
					if (canActFn() && owner !== undefined)
						cheats.requestExitFn(owner.setModeFx(mode, game));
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
				pending={!navigation.enabled || cheats.blocked}
				size="compact"
				value={selectedMode}
			/>
			{manual && owner !== undefined ? (
				<LinkButton
					data-action="advance editor board tick"
					className="ml-2 inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap px-3 py-1"
					data-ui="EditorBoardManualTick"
					disabled={!navigation.enabled || cheats.blocked}
					onClick={() => {
						if (!canActFn()) return;
						cheats.requestExitFn(
							owner
								.runCommandsFx(
									project,
									[
										{
											id: "ui-tick",
											type: "tick",
											data: {
												elapsedMs: 100,
											},
										},
									],
									undefined,
									game,
								)
								.pipe(Effect.asVoid),
						);
					}}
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
