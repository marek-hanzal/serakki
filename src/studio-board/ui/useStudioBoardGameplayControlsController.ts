import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { use, useCallback, useLayoutEffect, useMemo } from "react";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { applyBoardTemplateFx } from "~/board-template/fx/applyBoardTemplateFx";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { StudioBoardGameAtom } from "~/studio-board/atom/StudioBoardGameAtom";
import { StudioBoardGameResourceOwnerAtom } from "~/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { StudioBoardManualModeAtom } from "~/studio-board/atom/StudioBoardManualModeAtom";
import type { StudioBoardModeSchema } from "~/studio-board/schema/StudioBoardModeSchema";
import type { StudioBoardGame } from "~/studio-board/type/StudioBoardGame";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import { useRuntimeSelector } from "~/game-presentation/ui/useRuntimeSelector";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { setGameTimeFx } from "~/game-cheat/fx/setGameTimeFx";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

export namespace useStudioBoardGameplayControlsController {
	export interface Props {
		readonly game: StudioBoardGame;
		readonly project: ProjectPayloadSchema.Type;
	}
	export interface Output {
		readonly blocked: boolean;
		readonly resetDisabled: boolean;
		readonly showManualTick: boolean;
		readonly selectedMode: StudioBoardModeSchema.Type;
		readonly templateUid: string;
		readonly templates: readonly TemplateSchema.Type[];
		readonly time: GameTimeSchema.Type;
		readonly changeTimeFn: (time: GameTimeSchema.Type) => void;
		readonly resetFn: () => void;
		readonly changeTemplateFn: (templateUid: string) => void;
		readonly changeModeFn: (mode: StudioBoardModeSchema.Type) => void;
		readonly tickFn: () => void;
	}
}

const readCurrentTemplateUidFn = (runtime: RuntimeSchema.Type) =>
	runtime.templateUidBySpace[runtime.currentSpace] ?? "";
const readTimeFn = (runtime: RuntimeSchema.Type) => Math.floor(runtime.time);

/** Admits toolbar commands only to this mounted Board visit; existing owners retain settlement. */
export const useStudioBoardGameplayControlsController = ({
	game,
	project,
}: useStudioBoardGameplayControlsController.Props): useStudioBoardGameplayControlsController.Output => {
	const owner = useAtomValue(StudioBoardGameResourceOwnerAtom);
	const registry = use(RegistryContext);
	const router = useRouter();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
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
	const canActFn = useCallback(() => {
		if (!visit.active || !navigation.enabled || !navigation.canNavigateFn()) return false;
		if (registry.get(StudioProjectAtom(project.projectId)) !== project) return false;
		const state = registry.get(StudioBoardGameAtom);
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
	}, [
		visit,
		navigation,
		registry,
		project,
		game,
		router,
		studioEntry,
	]);
	const manual = useAtomValue(StudioBoardManualModeAtom);
	const cheats = useCheatsModel(game);
	const templateUid = useRuntimeSelector(game, readCurrentTemplateUidFn);
	const time = useRuntimeSelector(game, readTimeFn);
	const changeTimeFn = useCallback(
		(next: GameTimeSchema.Type) => {
			if (canActFn()) cheats.requestControlFn(game.runFx(setGameTimeFx(next)));
		},
		[
			canActFn,
			cheats.requestControlFn,
			game,
		],
	);
	let selectedMode: StudioBoardModeSchema.Type;
	if (manual) selectedMode = "manual";
	else if (cheats.speedUpGameplay) selectedMode = "speed_up";
	else selectedMode = "default";
	const changeTemplateFn = useCallback(
		(uid: string) => {
			if (!canActFn()) return;
			cheats.requestControlFn(
				game
					.runFx(
						applyBoardTemplateFx({
							templateUid: uid,
							space: game.getSnapshotFn().currentSpace,
						}),
					)
					.pipe(Effect.asVoid),
			);
		},
		[
			canActFn,
			game,
			cheats.requestControlFn,
		],
	);
	return {
		blocked: !navigation.enabled || cheats.blocked,
		resetDisabled: !navigation.enabled || cheats.blocked || owner === undefined,
		showManualTick: manual && owner !== undefined,
		selectedMode,
		templateUid,
		time,
		changeTimeFn,
		templates: game.config.templates ?? [],
		resetFn: () => {
			if (canActFn() && owner !== undefined)
				cheats.requestControlFn(owner.resetFx(project, game));
		},
		changeTemplateFn,
		changeModeFn: (mode) => {
			if (canActFn() && owner !== undefined)
				cheats.requestControlFn(owner.setModeFx(mode, game));
		},
		tickFn: () => {
			if (!canActFn() || owner === undefined) return;
			cheats.requestControlFn(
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
		},
	};
};
