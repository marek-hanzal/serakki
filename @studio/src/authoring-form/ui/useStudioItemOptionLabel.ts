import { useCallback } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";

/** Resolves one canonical item reference into compact select-option copy. */
export const useStudioItemOptionLabel = () => {
	const project = useStudioProject();
	const items = project.config.itemById;
	return useCallback(
		(itemUid: number, fallback: string) => {
			if (itemUid === 0) return fallback;
			const title = items.get(itemUid)?.title;
			return title === undefined || title.length === 0 ? fallback : title;
		},
		[
			items,
		],
	);
};
