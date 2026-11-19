import { useMemo } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";

/** Resolves one canonical project item by its immutable UID. */
export const useItemByUid = (uid: number) => {
	const project = useStudioProject();
	return useMemo(
		() => project.config.itemById.get(uid),
		[
			project.config.itemById,
			uid,
		],
	);
};
