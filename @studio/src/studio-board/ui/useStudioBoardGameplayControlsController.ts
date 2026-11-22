import { GameClock } from "~/game-time/constant/GameClock";
import type { z } from "zod";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { Effect } from "effect";
import { use, useCallback } from "react";
import { match } from "ts-pattern";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { StudioBoardGameAtom } from "~studio/studio-board/atom/StudioBoardGameAtom";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { StudioBoardManualModeAtom } from "~studio/studio-board/atom/StudioBoardManualModeAtom";
import type { StudioBoardModeSchema } from "~studio/studio-board/schema/StudioBoardModeSchema";
import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";
import { usePlaybackControl } from "~/game-playback/ui/usePlaybackControl";
import { useGameSelector } from "~/game-presentation/ui/useGameSelector";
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
const readTimeFn = (status: GameWorkerProtocolSchema.Session) =>
	Math.floor(status.timeOfDayMs / GameClock.MinuteMs) * GameClock.MinuteMs;

/** Admits toolbar commands only to this mounted Board visit; existing owners retain settlement. */
export const useStudioBoardGameplayControlsController = ({
	game,
	project,
}: useStudioBoardGameplayControlsController.Props): useStudioBoardGameplayControlsController.Output => {
	const owner = useAtomValue(StudioBoardGameResourceOwnerAtom);
	const registry = use(RegistryContext);
	const navigation = useStudioShellNavigation();
	const ownsVisitFn = useRouteVisit({
		enabled: navigation.enabled,
		canNavigateFn: navigation.canNavigateFn,
		route: {
			path: "/studio/$projectId/board",
			params: {
				projectId: project.projectId,
			},
		},
		// A replaced Board or project payload also retires the toolbar.
		deps: [
			game,
			project,
		],
	});
	const canActFn = useCallback(() => {
		if (!ownsVisitFn()) return false;
		if (registry.get(StudioProjectAtom(project.projectId)) !== project) return false;
		const state = registry.get(StudioBoardGameAtom);
		return state.type === "ready" && state.resource.game === game;
	}, [
		ownsVisitFn,
		registry,
		project,
		game,
	]);
	const manual = useAtomValue(StudioBoardManualModeAtom);
	const playback = usePlaybackControl(game);
	const spaceUid = useGameSelector(
		game.subscribeStatusFn,
		game.getStatusFn,
		readCurrentSpaceUidFn,
	);
	const time = useGameSelector(game.subscribeStatusFn, game.getStatusFn, readTimeFn);
	const changeTimeFn = useCallback(
		(next: GameTimeSchema.Type) => {
			if (canActFn())
				playback.requestControlFn(
					requestGameWorkerFx({
						game,
						request: {
							op: "world.setTime",
							payload: {
								timeOfDayMs: next,
							},
						},
					}).pipe(Effect.asVoid, Effect.uninterruptible),
				);
		},
		[
			canActFn,
			playback.requestControlFn,
			game,
		],
	);
	let selectedMode: StudioBoardModeSchema.Type;
	if (manual) selectedMode = "manual";
	else if (playback.speedUpGameplay) selectedMode = "speed_up";
	else selectedMode = "default";
	const changeSpaceFn = useCallback(
		(uid: number) => {
			if (!canActFn()) return;
			playback.requestControlFn(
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
			playback.requestControlFn,
		],
	);
	return {
		blocked: !navigation.enabled || playback.blocked,
		resetDisabled: !navigation.enabled || playback.blocked || owner === undefined,
		tickDisabled: !manual || !navigation.enabled || playback.blocked || owner === undefined,
		selectedMode,
		spaceUid,
		time,
		changeTimeFn,
		spaces: game.config.spaces ?? [],
		resetFn: () => {
			if (canActFn() && owner !== undefined)
				playback.requestControlFn(owner.resetFx(project, game));
		},
		changeSpaceFn,
		cycleModeFn: () => {
			if (canActFn() && owner !== undefined)
				playback.requestControlFn(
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
			playback.requestControlFn(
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
