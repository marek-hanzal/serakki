import type { z } from "zod";
import { useMemo, useState } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioCatalogSearch } from "~studio/authoring-shell/ui/useStudioCatalogSearch";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readAuthoredSpaceReferencesFn } from "~studio/game-config-validation/fn/readAuthoredSpaceReferencesFn";
import { useSpaceCommands } from "~studio/space-authoring/ui/useSpaceCommands";

export namespace useSpacesController {
	export interface Output {
		readonly projectId: string;
		readonly search: useStudioCatalogSearch.Output<z.infer<typeof SpaceSchema>>;
		readonly filter: "all" | "unused";
		readonly spaces: readonly z.infer<typeof SpaceSchema>[];
		readonly spaceCount: number;
		readonly copyPendingUid: number | undefined;
		readonly copyError: string | undefined;
		readonly copyFn: (spaceUid: number) => Promise<void>;
		readonly changeFilterFn: (filter: "all" | "unused") => void;
	}
}

/** Keeps catalog view intent while projecting each canonical publication; commands retain settlement. */
export const useSpacesController = (): useSpacesController.Output => {
	const project = useStudioProject();
	const {
		pendingUid: copyPendingUid,
		error: copyError,
		copyFn,
	} = useSpaceCommands({
		project,
	});
	const [filter, setFilterFn] = useState<"all" | "unused">("all");
	const usedSpaceUids = useMemo(() => {
		const used = new Set([
			project.config.start.currentSpaceUid,
		]);
		for (const item of project.config.itemById.values())
			for (const reference of readAuthoredSpaceReferencesFn(item))
				used.add(reference.spaceUid);
		return used;
	}, [
		project.config.start.currentSpaceUid,
		project.config.itemById,
	]);
	const search = useStudioCatalogSearch(project.config.spaces);
	const spaces = useMemo(
		() => search.matches.filter(({ uid }) => filter === "all" || !usedSpaceUids.has(uid)),
		[
			search.matches,
			filter,
			usedSpaceUids,
		],
	);
	return {
		projectId: project.projectId,
		search,
		filter,
		spaces,
		spaceCount: project.config.spaces.length,
		copyPendingUid,
		copyError,
		copyFn,
		changeFilterFn: setFilterFn,
	};
};
