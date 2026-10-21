import { useMemo } from "react";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";

/** Resolves one canonical project item by its immutable UID. */
export const useItemByUid = (uid: string) => {
	const project = useStudioProject();
	return useMemo(
		() => project.config.itemById.get(uid),
		[
			project.config.itemById,
			uid,
		],
	);
};
