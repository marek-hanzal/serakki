import type { z } from "zod";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { use, useCallback, useLayoutEffect, useMemo } from "react";
import { isMatching, match } from "ts-pattern";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { StudioBoardGameAtom } from "~studio/studio-board/atom/StudioBoardGameAtom";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { StudioBoardManualModeAtom } from "~studio/studio-board/atom/StudioBoardManualModeAtom";
import type { StudioBoardModeSchema } from "~studio/studio-board/schema/StudioBoardModeSchema";
import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import { useGameStatusSelector } from "~/game-presentation/ui/useGameStatusSelector";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

export namespace useStudioBoardGameplayControlsController {
	export interface Props {
		readonly game: StudioBoardGame;
		readonly project: ProjectPayloadSchema.Type;
	}
	export interface Output {
		readonly blocked: boolean;
		readonly resetDisabled: boolean;
		readonly tickDisabled: boolean;
		readonly selectedMode: StudioBoardModeSchema.Type;
		readonly spaceUid: number;
		readonly spaces: readonly z.infer<typeof SpaceSchema>[];
		readonly time: GameTimeSchema.Type;
		readonly changeTimeFn: (time: GameTimeSchema.Type) => void;
		readonly resetFn: () => void;
		readonly changeSpaceFn: (spaceUid: number) => void;
		readonly cycleModeFn: () => void;
		readonly tickFn: () => void;
	}
}

const readCurrentSpaceUidFn = (status: GameWorkerProtocolSchema.Session) => status.currentSpaceUid;
const readTimeFn = (status: GameWorkerProtocolSchema.Session) => Math.floor(status.worldTime);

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
			router.matchRoutes(router.state.location).some(
				(match) =>
					match.fullPath === resolvePath(studioEntry, "./board", "preserve") &&
					isMatching(
						{
							projectId: project.projectId,
						},
						match.params,
					),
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
	const spaceUid = useGameStatusSelector(game, readCurrentSpaceUidFn);
	const time = useGameStatusSelector(game, readTimeFn);
	const changeTimeFn = useCallback(
		(next: GameTimeSchema.Type) => {
			if (canActFn())
				cheats.requestControlFn(
					requestGameWorkerFx({
						game,
						request: {
							op: "cheat.setWorldTime",
							payload: {
								time: next,
							},
						},
					}).pipe(Effect.asVoid, Effect.uninterruptible),
				);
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
	const changeSpaceFn = useCallback(
		(uid: number) => {
			if (!canActFn()) return;
			cheats.requestControlFn(
				requestGameWorkerFx({
					game,
					request: {
						op: "studio.resetSpace",
						payload: {
							spaceUid: uid,
							space: game.getStatusFn().currentSpace,
						},
					},
				}).pipe(Effect.asVoid, Effect.uninterruptible),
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
		tickDisabled: !manual || !navigation.enabled || cheats.blocked || owner === undefined,
		selectedMode,
		spaceUid,
		time,
		changeTimeFn,
		spaces: game.config.spaces ?? [],
		resetFn: () => {
			if (canActFn() && owner !== undefined)
				cheats.requestControlFn(owner.resetFx(project, game));
		},
		changeSpaceFn,
		cycleModeFn: () => {
			if (canActFn() && owner !== undefined)
				cheats.requestControlFn(
					owner.setModeFx(
						match(selectedMode)
							.with("default", () => "speed_up" as const)
							.with("speed_up", () => "manual" as const)
							.with("manual", () => "default" as const)
							.exhaustive(),
						game,
					),
				);
		},
		tickFn: () => {
			if (!canActFn() || owner === undefined || !registry.get(StudioBoardManualModeAtom))
				return;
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
					.pipe(Effect.asVoid, Effect.uninterruptible),
			);
		},
	};
};
