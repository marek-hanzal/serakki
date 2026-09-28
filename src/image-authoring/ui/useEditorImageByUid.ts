import { useMemo } from "react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";

/** Reads one exact Image from the current canonical editor project snapshot. */
export const useEditorImageByUid = (resourceUid: string) => {
	const { resources } = useEditorProject();
	return useMemo(
		() =>
			resources.find((resource) => resource.uid === resourceUid && resource.type === "image"),
		[
			resourceUid,
			resources,
		],
	);
};
