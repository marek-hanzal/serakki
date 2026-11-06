import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import * as Atom from "effect/reactivity/Atom";
import { use, useLayoutEffect, useMemo, useState } from "react";

import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioAudioResourceManagerController } from "~/audio-authoring/ui/useStudioAudioResourceManagerController";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";

import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useStudioMusicManagerController {
	export type View = "all" | "playlist" | "unused";

	export interface Output extends useStudioAudioResourceManagerController.Output {
		readonly music: ReadonlyArray<ProjectResourceSchema.Type>;
		readonly playlistDisabled: boolean;
		readonly playlistError?: unknown;
		readonly playlistPending: boolean;
		readonly playlistResourceUids: ReadonlySet<string>;
		readonly setViewFn: (view: View) => void;
		readonly togglePlaylistFn: (resourceUid: string) => void;
		readonly togglingPlaylistResourceUid?: string;
		readonly view: View;
	}
}

/** Adds authored random-playlist selection to the shared Music audio library. */
export const useStudioMusicManagerController = (): useStudioMusicManagerController.Output => {
	const project = useStudioProject();
	const registry = use(RegistryContext);
	const router = useRouter();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
	// A project visit owns presentation; an admitted write keeps its domain-owned settlement.
	const commandAtom = useMemo(
		() =>
			RendererCommandRuntime.fn(
				(props: saveProjectConfigFx.Props) => saveProjectConfigFx(props),
				{
					concurrent: false,
				},
			).pipe(Atom.setIdleTTL(0)),
		[
			project.projectId,
		],
	);
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project,
			router,
			studioEntry,
			navigation.enabled,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const audio = useStudioAudioResourceManagerController({
		type: "music",
	});
	const playlistResult = useAtomValue(commandAtom);
	const togglePlaylistCommandFn = useAtomSet(commandAtom);
	const [togglingPlaylistResourceUid, setTogglingPlaylistResourceUidFn] = useState<string>();
	const [view, setViewFn] = useState<useStudioMusicManagerController.View>("all");
	const playlistResourceUids = useMemo(
		() => new Set(project.config.music?.playlist ?? []),
		[
			project.config.music?.playlist,
		],
	);
	const usedResourceUids = useMemo(
		() =>
			new Set(
				readGameResourceUsagesFn(project.config)
					.filter((usage) => usage.resourceType === "music")
					.map((usage) => usage.resourceUid),
			),
		[
			project.config,
		],
	);
	const music = useMemo(
		() =>
			audio.resources.filter((resource) => {
				const inPlaylist = playlistResourceUids.has(resource.uid);
				return (
					view === "all" ||
					(view === "playlist" ? inPlaylist : !usedResourceUids.has(resource.uid))
				);
			}),
		[
			audio.resources,
			playlistResourceUids,
			usedResourceUids,
			view,
		],
	);
	const playlistError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(playlistResult));
	const playlistPending = playlistResult.waiting;
	const togglePlaylistFn = (resourceUid: string) => {
		if (
			// biome-ignore lint/plugin/review-long-condition: A playlist edit requires live navigation, an idle command owner and the same published project snapshot.
			!owner.active ||
			!navigation.enabled ||
			!navigation.canNavigateFn() ||
			registry.get(commandAtom).waiting ||
			registry.get(StudioProjectAtom(project.projectId)) !== project
		)
			return;
		const routeId = resolvePath(studioEntry, "./music/", "preserve");
		if (
			!router
				.matchRoutes(router.state.location)
				.some(
					(match) =>
						match.routeId === routeId &&
						"projectId" in match.params &&
						match.params.projectId === project.projectId,
				)
		)
			return;
		if (
			!project.resources.some(
				(resource) => resource.type === "music" && resource.uid === resourceUid,
			)
		)
			return;
		setTogglingPlaylistResourceUidFn(resourceUid);
		const playlist = playlistResourceUids.has(resourceUid)
			? (project.config.music?.playlist ?? []).filter((id) => id !== resourceUid)
			: [
					...(project.config.music?.playlist ?? []),
					resourceUid,
				];
		togglePlaylistCommandFn({
			config: {
				...serializeGameConfigFn(project.config),
				music: {
					...project.config.music,
					playlist,
				},
			},
			expectedRevision: project.revision,
			projectId: project.projectId,
		});
	};

	return {
		activeResourceUid: audio.activeResourceUid,
		filesInputRef: audio.filesInputRef,
		importDisabled: audio.importDisabled,
		importError: audio.importError,
		importPending: audio.importPending,
		isImportPendingFn: audio.isImportPendingFn,
		music,
		onFilesChangeFn: audio.onFilesChangeFn,
		openFilesImportFn: audio.openFilesImportFn,
		playbackError: audio.playbackError,
		playbackProgress: audio.playbackProgress,
		playlistDisabled: !navigation.enabled || playlistPending,
		playlistError,
		playlistPending,
		playlistResourceUids,
		playing: audio.playing,
		query: audio.query,
		resources: audio.resources,
		setQueryFn: audio.setQueryFn,
		setViewFn,
		setVolumeFn: audio.setVolumeFn,
		seekPlaybackFn: audio.seekPlaybackFn,
		togglePlaybackFn: audio.togglePlaybackFn,
		togglePlaylistFn,
		togglingPlaylistResourceUid: playlistPending ? togglingPlaylistResourceUid : undefined,
		totalResourceCount: audio.totalResourceCount,
		type: audio.type,
		view,
		volume: audio.volume,
	};
};
