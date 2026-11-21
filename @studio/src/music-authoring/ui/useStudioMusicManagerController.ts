import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { useMemo, useState } from "react";
import { useStudioAudioResourceManagerController } from "~studio/audio-authoring/ui/useStudioAudioResourceManagerController";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";

export namespace useStudioMusicManagerController {
	export type View = "all" | "unused";
	export interface Output extends useStudioAudioResourceManagerController.Output {
		readonly music: ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
		readonly setViewFn: (view: View) => void;
		readonly view: View;
	}
}

/** The Music library manages media; playlist membership belongs to playlist drafts. */
export const useStudioMusicManagerController = (): useStudioMusicManagerController.Output => {
	const project = useStudioProject();
	const audio = useStudioAudioResourceManagerController({
		type: "music",
	});
	const [view, setViewFn] = useState<useStudioMusicManagerController.View>("all");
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
			audio.resources.filter(
				(resource) => view === "all" || !usedResourceUids.has(resource.uid),
			),
		[
			audio.resources,
			usedResourceUids,
			view,
		],
	);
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
		playing: audio.playing,
		query: audio.query,
		resources: audio.resources,
		setQueryFn: audio.setQueryFn,
		setViewFn,
		setVolumeFn: audio.setVolumeFn,
		seekPlaybackFn: audio.seekPlaybackFn,
		togglePlaybackFn: audio.togglePlaybackFn,
		totalResourceCount: audio.totalResourceCount,
		type: audio.type,
		view,
		volume: audio.volume,
	};
};
