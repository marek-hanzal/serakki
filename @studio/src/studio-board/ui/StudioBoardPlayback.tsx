import { StudioPlaybackEvent } from "~studio/studio-board/constant/StudioPlaybackEvent";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { Effect, SubscriptionRef } from "effect";
import { use, useLayoutEffect, useRef, type ReactNode } from "react";
import { isMatching } from "ts-pattern";
import { z } from "zod";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useGameViewSelector } from "~/game-presentation/ui/useGameViewSelector";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import { StudioBoardGameAtom } from "~studio/studio-board/atom/StudioBoardGameAtom";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { StudioBoardManualModeAtom } from "~studio/studio-board/atom/StudioBoardManualModeAtom";
import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { readDataUiFn } from "~studio/ui/fn/readDataUiFn";

const CommandSchema = z.strictObject({
	mode: z.enum([
		"manual",
		"default",
	]),
	replyFn: z.custom<(error?: string) => void>((value) => typeof value === "function"),
});
const readSpaceFn = (snapshot: GameWorkerClient.View) => snapshot.view.board?.space;
const readSpaceUidFn = (snapshot: GameWorkerClient.View) => snapshot.view.board?.spaceUid;

/** Directing controls playback only for the exact mounted, admitted Board visit. */
export const StudioBoardPlayback = ({
	game,
	project,
	children,
}: {
	readonly game: StudioBoardGame;
	readonly project: ProjectPayloadSchema.Type;
	readonly children: ReactNode;
}) => {
	const owner = useAtomValue(StudioBoardGameResourceOwnerAtom);
	const paused = useAtomValue(StudioBoardManualModeAtom);
	const space = useGameViewSelector(game, readSpaceFn);
	const spaceUid = useGameViewSelector(game, readSpaceUidFn);
	const ref = useRef<HTMLDivElement>(null);
	const registry = use(RegistryContext);
	const navigation = useStudioShellNavigation();
	const router = useRouter();
	const entry = useStudioEntry();
	useLayoutEffect(() => {
		const node = ref.current;
		if (node === null || owner === undefined) return;
		let active = true;
		const acceptFn = (event: Event) => {
			if (!(event instanceof CustomEvent)) return;
			const parsed = CommandSchema.safeParse(event.detail);
			if (!parsed.success) return;
			const { mode, replyFn } = parsed.data;
			const state = registry.get(StudioBoardGameAtom);
			if (
				// biome-ignore lint/plugin/review-long-condition: Each independent guard pins external playback to the current admitted route, project publication and exact live game.
				!active ||
				registry.get(StudioProjectAtom(project.projectId)) !== project ||
				state.type !== "ready" ||
				state.resource.game !== game ||
				!router.matchRoutes(router.state.location).some(
					(match) =>
						match.routeId === resolvePath(entry, "./board", "preserve") &&
						isMatching(
							{
								projectId: project.projectId,
							},
							match.params,
						),
				)
			) {
				replyFn("This Board no longer admits playback controls.");
				return;
			}
			// Pausing is cleanup for an already-owned session, even while a modal blocks navigation.
			if (mode === "default" && (!navigation.enabled || !navigation.canNavigateFn())) {
				replyFn("Studio navigation currently blocks playback resume.");
				return;
			}
			void Effect.runPromise(owner.setModeFx(mode, game)).then(
				() => {
					const next = SubscriptionRef.getUnsafe(owner.state);
					replyFn(
						active && next.type === "ready" && next.resource.game === game
							? undefined
							: "The Board was replaced during playback control.",
					);
				},
				() => replyFn("Studio playback control failed."),
			);
		};
		node.addEventListener(StudioPlaybackEvent, acceptFn);
		return () => {
			active = false;
			node.removeEventListener(StudioPlaybackEvent, acceptFn);
		};
	}, [
		owner,
		game,
		project,
		registry,
		navigation,
		router,
		entry,
	]);
	return (
		<div
			ref={ref}
			className="size-full min-h-0"
			{...readDataUiFn({
				dataUi: "StudioBoardPlayback",
				state: {
					space,
					spaceUid,
					sessionId: game.sessionId,
					launch: game.launchId,
					paused,
				},
			})}
		>
			{children}
		</div>
	);
};
