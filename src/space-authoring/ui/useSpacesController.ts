import { useMemo, useState } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readAuthoredSpaceReferencesFn } from "~/game-config-validation/fn/readAuthoredSpaceReferencesFn";
import { useSpaceCommands } from "~/space-authoring/ui/useSpaceCommands";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { useDebouncedSearchQuery } from "~/ui/ui/useDebouncedSearchQuery";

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
	const usedSpaceUids = useMemo(() => {
		const used = new Set(project.config.start.initialSpaceUids);
		for (const item of project.config.itemById.values())
			for (const reference of readAuthoredSpaceReferencesFn(item))
				used.add(reference.spaceUid);
		for (const space of project.config.spaces)
			for (const reference of readAuthoredSpaceReferencesFn(space))
				used.add(reference.spaceUid);
		return used;
	}, [
		project.config.start.initialSpaceUids,
		project.config.itemById,
		project.config.spaces,
	]);
	const search = useDebouncedSearchQuery(query);
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: [
					...(project.config.spaces ?? []),
				]
					.sort(
						(a, b) =>
							a.title.localeCompare(b.title, undefined, {
								sensitivity: "base",
							}) || a.uid.localeCompare(b.uid),
					)
					.map((space) => ({
						value: space,
						terms: [
							space.title,
						],
						identityTerms: [
							space.uid,
						],
					})),
			}),
		[
			project.config.spaces,
		],
	);
	const spaces = useMemo(
		() => searchFn(search).filter(({ uid }) => filter === "all" || !usedSpaceUids.has(uid)),
		[
			searchFn,
			search,
			filter,
			usedSpaceUids,
		],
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
