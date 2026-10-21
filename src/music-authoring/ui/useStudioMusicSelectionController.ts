import { useCallback, useMemo } from "react";
import { useStudioAudioPreview } from "~/audio-authoring/ui/useStudioAudioPreview";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioProjectSearch } from "~/authoring-session/ui/useStudioProjectSearch";
import type { StudioSearchOption } from "~/studio-control/type/StudioSearchOption";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

export namespace useStudioMusicSelectionController {
	export interface Props {
		readonly resourceUid?: string;
		readonly onChangeFn?: (resourceUid: string | undefined) => void;
	}
	export interface Output {
		readonly projectId: string;
		readonly options: readonly StudioSearchOption[];
		readonly searchFn: (query: string) => readonly string[];
		readonly selected: ProjectResourceSchema.Type | undefined;
		readonly selectedActive: boolean;
		readonly preview: useStudioAudioPreview.Output;
		readonly chooseMusicFn: (resourceUid: string) => void;
		readonly clearMusicFn: () => void;
		readonly seekSelectedFn: (progress: number) => void;
		readonly toggleSelectedFn: () => void;
	}
}

/** Coordinates selection with one preview session; project metadata and native audio keep their truth. */
export const useStudioMusicSelectionController = ({
	resourceUid,
	onChangeFn,
}: useStudioMusicSelectionController.Props): useStudioMusicSelectionController.Output => {
	const project = useStudioProject();
	const search = useStudioProjectSearch();
	const searchFn = useCallback(
		(query: string) => search.searchResourcesFn("music", query).map(({ uid }) => uid),
		[
			search,
		],
	);
	const music = useMemo(
		() => project.resources.filter((resource) => resource.type === "music"),
		[
			project.resources,
		],
	);
	const resourceUids = useMemo(
		() => music.map(({ uid }) => uid),
		[
			music,
		],
	);
	const options = useMemo(
		() =>
			music.map((resource) => ({
				id: resource.uid,
				label: resource.title ?? resource.uid,
				terms: [
					resource.title ?? resource.uid,
					resource.uid,
				],
			})),
		[
			music,
		],
	);
	const preview = useStudioAudioPreview({
		resourceUids,
		type: "music",
	});
	const selected = music.find(({ uid }) => uid === resourceUid);
	const chooseMusicFn = useCallback(
		(uid: string) => onChangeFn?.(uid || undefined),
		[
			onChangeFn,
		],
	);
	return {
		projectId: project.projectId,
		options,
		searchFn,
		selected,
		selectedActive: preview.activeResourceUid === resourceUid,
		preview,
		chooseMusicFn,
		clearMusicFn: () => onChangeFn?.(undefined),
		seekSelectedFn: (progress) => {
			if (selected !== undefined) preview.seekPlaybackFn(selected.uid, progress);
		},
		toggleSelectedFn: () => {
			if (selected !== undefined) preview.togglePlaybackFn(selected.uid);
		},
	};
};
