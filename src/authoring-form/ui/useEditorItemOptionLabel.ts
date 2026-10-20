import { useCallback } from "react";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";

/** Resolves one canonical item reference into compact select-option copy. */
export const useEditorItemOptionLabel = () => {
	const project = useEditorProject();
	const items = project.config.itemById;
	return useCallback(
		(itemUid: string, fallback: string) => {
			if (itemUid.length === 0) return fallback;
			const title = items.get(itemUid)?.title;
			return title === undefined || title.length === 0 ? fallback : title;
		},
		[
			items,
		],
	);
};
