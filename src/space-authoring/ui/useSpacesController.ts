import { useState } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readItemSpaceReferencesFn } from "~/game-config-validation/fn/readItemSpaceReferencesFn";
import { useSpaceCommands } from "~/space-authoring/ui/useSpaceCommands";

export namespace useSpacesController {
	export interface Output {
		readonly projectId: string;
		readonly query: string;
		readonly filter: "all" | "unused";
		readonly spaces: readonly SpaceSchema.Type[];
		readonly spaceCount: number;
		readonly copyPendingUid: string | undefined;
		readonly copyError: string | undefined;
		readonly copyFn: (spaceUid: string) => Promise<void>;
		readonly changeQueryFn: (query: string) => void;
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
	const [query, setQueryFn] = useState("");
	const [filter, setFilterFn] = useState<"all" | "unused">("all");
	const allSpaces = project.config.spaces ?? [];
	const usedSpaceUids = new Set(project.config.start.initialSpaceUids);
	for (const item of project.config.itemById.values())
		for (const reference of readItemSpaceReferencesFn(item))
			usedSpaceUids.add(reference.spaceUid);
	const spaces = allSpaces
		.filter(
			(space) =>
				(filter === "all" || !usedSpaceUids.has(space.uid)) &&
				`${space.title} ${space.uid}`
					.toLocaleLowerCase()
					.includes(query.toLocaleLowerCase()),
		)
		.sort(
			(a, b) =>
				a.title.localeCompare(b.title, undefined, {
					sensitivity: "base",
				}) || a.uid.localeCompare(b.uid),
		);
	return {
		projectId: project.projectId,
		query,
		filter,
		spaces,
		spaceCount: allSpaces.length,
		copyPendingUid,
		copyError,
		copyFn,
		changeQueryFn: setQueryFn,
		changeFilterFn: setFilterFn,
	};
};
