import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { type ChangeEventHandler, type RefObject, useMemo, useState } from "react";

import { useStudioAudioPreview } from "~studio/audio-authoring/ui/useStudioAudioPreview";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioProjectSearch } from "~studio/authoring-session/ui/useStudioProjectSearch";
import { useStudioResourceImport } from "~studio/resource-authoring/ui/useStudioResourceImport";
import { useDebouncedSearchQuery } from "~/primitive/ui/useDebouncedSearchQuery";

export namespace useStudioAudioResourceManagerController {
	export type ResourceType = "music" | "sfx";

	export interface Props {
		readonly type: ResourceType;
		readonly isImportBlockedFn?: () => boolean;
	}

	export interface Output extends useStudioAudioPreview.Output {
		readonly filesInputRef: RefObject<HTMLInputElement | null>;
		readonly importDisabled: boolean;
		readonly importError?: unknown;
		readonly importPending: boolean;
		readonly isImportPendingFn: () => boolean;
		readonly onFilesChangeFn: ChangeEventHandler<HTMLInputElement>;
		readonly openFilesImportFn: () => void;
		readonly query: string;
		readonly resources: ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
		readonly setQueryFn: (query: string) => void;
		readonly totalResourceCount: number;
		readonly type: ResourceType;
	}
}

/** Owns one typed audio library and one lazily loaded Studio preview player. */
export const useStudioAudioResourceManagerController = ({
	type,
	isImportBlockedFn,
}: useStudioAudioResourceManagerController.Props): useStudioAudioResourceManagerController.Output => {
	const project = useStudioProject();
	const search = useStudioProjectSearch();
	const resourceImport = useStudioResourceImport({
		projectId: project.projectId,
		type,
		isImportBlockedFn,
	});
	const [query, setQueryFn] = useState("");
	const searchQuery = useDebouncedSearchQuery(query);
	const allResources = useMemo(
		() => project.resources.filter((resource) => resource.type === type),
		[
			project.resources,
			type,
		],
	);
	const resources = useMemo(
		() => search.searchResourcesFn(type, searchQuery),
		[
			search,
			type,
			searchQuery,
		],
	);
	const resourceUids = useMemo(
		() => allResources.map(({ uid }) => uid),
		[
			allResources,
		],
	);

	const preview = useStudioAudioPreview({
		resourceUids,
		type,
	});

	return {
		activeResourceUid: preview.activeResourceUid,
		filesInputRef: resourceImport.filesInputRef,
		importDisabled: resourceImport.importDisabled,
		importError: resourceImport.importError,
		importPending: resourceImport.importPending,
		isImportPendingFn: resourceImport.isImportPendingFn,
		onFilesChangeFn: resourceImport.onFilesChangeFn,
		openFilesImportFn: resourceImport.openFilesImportFn,
		playbackError: preview.playbackError,
		playbackProgress: preview.playbackProgress,
		playing: preview.playing,
		query,
		resources,
		setQueryFn,
		setVolumeFn: preview.setVolumeFn,
		seekPlaybackFn: preview.seekPlaybackFn,
		togglePlaybackFn: preview.togglePlaybackFn,
		totalResourceCount: allResources.length,
		type,
		volume: preview.volume,
	};
};
