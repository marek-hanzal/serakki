import { useMemo } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";

/** Reads one exact Image from the current canonical Studio project snapshot. */
export const useStudioImageByUid = (resourceUid: number) => {
	const { resources } = useStudioProject();
	return useMemo(
		() =>
			resources.find((resource) => resource.uid === resourceUid && resource.type === "image"),
		[
			resourceUid,
			resources,
		],
	);
};
